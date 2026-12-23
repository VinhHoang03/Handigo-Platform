import { createHash } from "node:crypto";
import mongoose from "mongoose";
import type { ChangeStream, ChangeStreamDocument, Document, ResumeToken } from "mongodb";
import { AgentCaseSubscription, AgentOrderCursor, AgentOrderMessage, AgentOrderSubscription } from "../models/agentOrderProgress.model";
import { Order } from "../models/order.model";
import { Payment } from "../models/payment.model";
import { RepairQuotation } from "../models/repairQuotation.model";
import { Refund } from "../models/refund.model";
import { SupportTicket } from "../models/supportTicket.model";
import { Report } from "../models/report.model";
import type { AgentSession } from "../ai/agent/agent-state";
import type { SessionEngine } from "../ai/session/session.service";
import type { AgentPaymentResult } from "./agentPayment.service";
import { emitToUser } from "../sockets/socketServer";
import { AppError } from "../utils/appError";
import { createLogger } from "../utils/logger";

const logger = createLogger("AgentOrderProgress");
const CURSOR_ID = "booking-progress";
const intermediateRefundMessageId = /^order-event:refund:[a-f\d]{24}:(?:requested|processing|failed)$/i;
const orderLabels: Record<string, string> = {
  created: "Đã tạo đơn, đang chờ xử lý.", accepted: "Thợ đã nhận đơn.",
  in_progress: "Thợ đang thực hiện dịch vụ.", completed: "Đơn hàng đã hoàn tất.",
  cancelled: "Đơn hàng đã được hủy.",
};
const bookingLabels: Record<string, string> = {
  awaiting_provider: "Đang chờ thợ xác nhận lịch hẹn.",
  awaiting_payment: "Thợ đã nhận lịch. Vui lòng thanh toán để xác nhận.",
  reserved: "Lịch hẹn đang được giữ chỗ.", confirmed: "Lịch hẹn đã được xác nhận.",
  rejected: "Thợ đã từ chối hoặc chưa phản hồi. Bạn có thể chọn thợ khác.", expired: "Lịch hẹn đã hết thời hạn xác nhận.",
};
const paymentLabels: Record<string, string> = {
  unpaid: "Đơn hàng chưa thanh toán.", partially_paid: "Đã nhận thanh toán một phần của đơn hàng.",
  paid: "Đã thanh toán đơn hàng thành công.", refunded: "Đã hoàn tiền cho đơn hàng.",
};
const reassignmentLabels: Record<string, string> = {
  awaiting_customer: "Vui lòng chọn thợ thay thế hoặc phản hồi yêu cầu đổi thợ.",
  matching: "Đang tìm kỹ thuật viên thay thế.", matched: "Đã tìm được kỹ thuật viên thay thế.",
  declined: "Bạn đã từ chối tìm kỹ thuật viên thay thế.", expired: "Yêu cầu đổi kỹ thuật viên đã hết hạn.",
  failed: "Chưa tìm được kỹ thuật viên thay thế.",
};

// Chỉ đưa các mốc nghiệp vụ công khai vào chat, không đưa ghi chú nội bộ hoặc dữ liệu cổng thanh toán.
export function describeOrderProgress(fields: Record<string, unknown>) {
  const lines: string[] = [];
  const label = (key: string, labels: Record<string, string>) => {
    const value = fields[key];
    if (typeof value === "string" && labels[value]) lines.push(labels[value]);
  };
  label("status", orderLabels);
  label("bookingStatus", bookingLabels);
  if (fields.paymentStatus !== "refunded") {
    if (fields.depositPaidAt) lines.push("Đã thanh toán tiền cọc.");
    else label("paymentStatus", paymentLabels);
  }
  if (fields.status === "cancelled") {
    const cancellation = fields.cancellation as { reason?: unknown } | undefined;
    const reason = fields["cancellation.reason"] ?? cancellation?.reason;
    lines.push(`Lý do: ${typeof reason === "string" && reason.trim() ? reason.trim().slice(0, 500) : "Chưa có thông tin."}`);
  }
  if ("providerId" in fields) lines.push(fields.providerId
    ? "Đã phân công thợ cho đơn." : "Đang tìm thợ cho đơn.");
  if (fields.readyForMatching === true) lines.push("Đơn đã sẵn sàng tìm thợ.");
  if (fields.currentQuotationId) lines.push("Thợ đã gửi báo giá. Bạn có thể xem trong chi tiết đơn.");
  if (fields.scheduledAt) {
    const date = new Date(String(fields.scheduledAt));
    if (Number.isFinite(date.getTime())) lines.push(`Lịch thực hiện: ${date.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric" })} lúc ${date.toLocaleTimeString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" })}.`);
  }
  if (fields["confirmation.providerConfirmedAt"]) lines.push("Nhà cung cấp đã xác nhận hoàn thành dịch vụ.");
  if (fields["confirmation.customerConfirmedAt"]) lines.push("Bạn đã xác nhận hoàn thành dịch vụ.");
  const overdueReview = fields.overdueReview as { escalatedAt?: unknown } | null | undefined;
  if (fields["overdueReview.escalatedAt"] || overdueReview?.escalatedAt) lines.push("Đơn hàng quá thời gian dự kiến và đang cần xác nhận tiến độ.");
  label("reassignment.status", reassignmentLabels);
  const confirmation = fields.confirmation as Record<string, unknown> | undefined;
  if (confirmation?.providerConfirmedAt) lines.push("Nhà cung cấp đã xác nhận hoàn thành dịch vụ.");
  if (confirmation?.customerConfirmedAt) lines.push("Bạn đã xác nhận hoàn thành dịch vụ.");
  const reassignment = fields.reassignment as { status?: string; reason?: string; expiresAt?: string | Date } | undefined;
  if (reassignment?.status && reassignmentLabels[reassignment.status]) lines.push(reassignmentLabels[reassignment.status]);
  if (reassignment?.status === "awaiting_customer") {
    if (reassignment.reason) lines.push(`Lý do: ${reassignment.reason}`);
    const deadline = new Date(reassignment.expiresAt || "");
    if (Number.isFinite(deadline.getTime())) lines.push(`Hạn phản hồi: ${deadline.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}.`);
  }
  return [...new Set(lines)];
}

type Recipient = { sessionId: string; userId: string; orderId?: mongoose.Types.ObjectId; createdAt: Date };

async function deliver(subscription: Recipient,
  id: string, content: string, createdAt: Date,
  choiceGroups?: Array<{ label: string; multiple: boolean; options: string[] }>, replaceContent = false, expectedContent?: string) {
  const value = {
    sessionId: subscription.sessionId, userId: subscription.userId,
    ...(subscription.orderId ? { orderId: subscription.orderId } : {}), content, createdAt,
    ...(choiceGroups?.length ? { choiceGroups } : {}),
  };
  const { content: updatedContent, choiceGroups: updatedChoices, ...identity } = value;
  const result = await AgentOrderMessage.updateOne({ _id: id, ...(expectedContent !== undefined ? { content: expectedContent } : {}) }, replaceContent ? {
    $setOnInsert: identity, $set: { content: updatedContent, ...(updatedChoices ? { choiceGroups: updatedChoices } : {}) },
  } : { $setOnInsert: value }, { upsert: expectedContent === undefined, runValidators: true });
  if (result.upsertedCount || replaceContent && result.modifiedCount) emitToUser(subscription.userId, "agent:order:message", {
    sessionId: subscription.sessionId,
    message: { _id: id, sender: "assistant", content, createdAt: createdAt.toISOString(),
      ...(choiceGroups?.length ? { choiceGroups } : {}) },
  });
  return result;
}

async function updateBookingPayment(subscription: Recipient, orderId: string, message: string) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const initial = await AgentOrderMessage.findOne({ _id: `booking:${orderId}`, sessionId: subscription.sessionId,
      userId: subscription.userId, orderId }).lean();
    if (!initial) return false;
    const succeeded = /Đã thanh toán (?:tiền cọc|thành công)|Đã thanh toán đơn hàng thành công|Đã nhận tiền cọc khảo sát/;
    // Phản hồi chờ QR đến muộn không được ghi đè mốc thanh toán thành công từ webhook.
    if (!succeeded.test(message) && succeeded.test(initial.content)) return true;
    const lines = initial.content.split("\n").filter((line) => !Object.values(paymentLabels).includes(line)
      && !/^(?:Đã (?:nhận|thanh toán) tiền cọc|Đã thanh toán thành công\.|Đang chờ thanh toán\.|Đã chọn tiền mặt)/.test(line));
    lines.splice(2, 0, message);
    const result = await deliver(subscription, initial._id, lines.join("\n"), initial.createdAt, initial.choiceGroups, true, initial.content);
    if (result.matchedCount) return true;
  }
  return false;
}

// Gộp kết quả tự động vào tiến độ đơn; tra cứu bằng tin nhắn vẫn có phản hồi riêng.
export async function combineAgentBookingPayment(session: AgentSession, result: unknown) {
  const payment = result as AgentPaymentResult | undefined;
  if (!payment?.orderId || !["paid", "deposit_paid", "pending", "cash_pending"].includes(payment.status)) return;
  if (!session.conversation.some((item) => item.id === `booking:${payment.orderId}`)) return;
  try {
    const merged = await updateBookingPayment({ sessionId: session.id, userId: session.userId, createdAt: new Date() }, payment.orderId, payment.message);
    if (!merged) return;
    const reply = [...session.conversation].reverse().find((item) => item.role === "assistant"
      && !item.id.startsWith("booking:") && !item.id.startsWith("order-event:")
      && !item.confirmationActionId && !item.choiceGroups?.length && item.content === payment.message);
    if (reply) session.conversation = session.conversation.filter((item) => item.id !== reply.id);
    await mergeAgentOrderMessages(session);
  } catch { logger.warn("Chưa gộp được thông báo đặt đơn và thanh toán; giữ phản hồi thanh toán trong phiên."); }
}

export async function orderProviderChoices(userId: string, orderId: string) {
  try {
    const { AgentOrderProviderService } = await import("./agentOrderProvider.service");
    const options = await AgentOrderProviderService.options(userId, orderId);
    if (!options.canChoose) return undefined;
    return [{ label: `Đổi thợ cho đơn ${options.orderCode}`, multiple: false,
      options: [...options.available.slice(0, 9).map((item) => `${item.name} (${item.id.slice(-6)})`),
        ...(options.canRespond ? ["Đồng ý để hệ thống tìm thợ thay thế", "Từ chối tìm thợ thay thế và hủy đơn"] : []),
        "Kiểm tra lại thợ phù hợp"] }];
  } catch {
    // Tra cứu thợ thất bại không được làm mất thông báo từ chối hoặc ngắt change stream.
    return [{ label: "Đổi thợ cho đơn đã tạo", multiple: false,
      options: [`Xem thợ thay thế cho đơn ${orderId}`] }];
  }
}

export async function trackAgentBooking(userId: string, sessionId: string, orderId: string) {
  const order = await Order.findOne({ _id: orderId, customerId: userId, isDeleted: false }).lean();
  if (!order) throw new AppError("Không tìm thấy đơn hàng của bạn để theo dõi.", 404);
  await AgentOrderSubscription.updateOne({ orderId: order._id }, { $setOnInsert: {
    userId, sessionId, createdAt: order.createdAt,
  } }, { upsert: true, runValidators: true });
  const subscription = await AgentOrderSubscription.findOne({ orderId: order._id, userId, sessionId }).lean();
  if (!subscription) return;
  // Nạp lại sau khi đăng ký để bù cập nhật đã xảy ra trong lúc thiết lập theo dõi.
  const current = await Order.findOne({ _id: orderId, customerId: userId, isDeleted: false }).lean();
  if (!current) return;
  await recoverOrderDetails(userId, orderId);
  await deliver(subscription, `booking:${orderId}`, `Mình sẽ tự động cập nhật tiến độ đơn ${current.orderCode} tại đây.\n${describeOrderProgress(current as unknown as Record<string, unknown>).join("\n")}`, subscription.createdAt,
    current.bookingStatus === "rejected" || current.reassignment?.status === "awaiting_customer" ? await orderProviderChoices(userId, orderId) : undefined);
}

export async function safelyTrackAgentBooking(userId: string, sessionId: string, orderId: string) {
  try { await trackAgentBooking(userId, sessionId, orderId); }
  catch { logger.warn("Đơn đã tạo thành công; sẽ đăng ký theo dõi lại từ kết quả đã lưu trong phiên.", { orderId, sessionId }); }
}

export async function safelyTrackAgentCase(userId: string, sessionId: string, caseId: string, kind: "ticket" | "complaint") {
  try {
    let owned = kind === "ticket"
      ? await SupportTicket.findOne({ _id: caseId, requesterId: userId, isDeleted: false }).lean()
      : await Report.findOne({ _id: caseId, reporterId: userId, reporterRole: "CUSTOMER", reportType: "service_quality", isDeleted: false }).lean();
    if (!owned) return;
    await AgentCaseSubscription.updateOne({ caseId, kind }, { $setOnInsert: { userId, sessionId, createdAt: owned.createdAt } },
      { upsert: true, runValidators: true });
    owned = kind === "ticket"
      ? await SupportTicket.findOne({ _id: caseId, requesterId: userId, isDeleted: false }).lean()
      : await Report.findOne({ _id: caseId, reporterId: userId, reporterRole: "CUSTOMER", reportType: "service_quality", isDeleted: false }).lean();
    if (!owned) return;
    // Nếu đăng ký trễ, bổ sung trạng thái/phản hồi hiện tại đã phát sinh trước khi theo dõi.
    if (owned.status !== (kind === "ticket" ? "open" : "pending")
      || ("responses" in owned && owned.responses.some((response) => response.responderRole === "ADMIN"))) {
      await publishAgentOrderChange(snapshotChange(kind === "ticket" ? SupportTicket.collection.collectionName : Report.collection.collectionName,
        owned as unknown as Document));
    }
    await AgentCaseSubscription.updateOne({ caseId, kind, userId, sessionId }, { $set: { initializedAt: new Date() } },
      { runValidators: true });
  } catch { logger.warn("Hồ sơ đã tạo thành công; sẽ đăng ký theo dõi lại từ kết quả đã lưu trong phiên.", { caseId, sessionId }); }
}

export async function restoreAgentProgressTracking(session: AgentSession) {
  for (const action of session.actions) {
    if (action.status !== "SUCCEEDED" || !action.result || typeof action.result !== "object") continue;
    const result = action.result as Record<string, unknown>;
    if (action.tool === "create_booking" && typeof result.orderId === "string" && mongoose.isObjectIdOrHexString(result.orderId)) {
      if (!await AgentOrderMessage.exists({ _id: `booking:${result.orderId}`, sessionId: session.id, userId: session.userId })) {
        await safelyTrackAgentBooking(session.userId, session.id, result.orderId);
      } else {
        await restoreBookingCompletion(session, result.orderId);
      }
    }
    if (["create_support_ticket", "create_complaint"].includes(action.tool)
      && typeof result.id === "string" && mongoose.isObjectIdOrHexString(result.id)) {
      const kind = action.tool === "create_support_ticket" ? "ticket" : "complaint";
      if (!await AgentCaseSubscription.exists({ caseId: result.id, kind, userId: session.userId, sessionId: session.id,
        initializedAt: { $exists: true } })) {
        await safelyTrackAgentCase(session.userId, session.id, result.id, kind);
      }
    }
  }
}

async function restoreBookingCompletion(session: AgentSession, orderId: string) {
  const scope = { orderId, sessionId: session.id, userId: session.userId };
  // Nhận cả thông báo hoàn thành cũ có ID sinh từ sự kiện MongoDB.
  if (await AgentOrderMessage.exists({ ...scope, content: /^Đơn hàng đã hoàn tất\.$/m })) return;
  const order = await Order.findOne({ _id: orderId, customerId: session.userId, status: "completed", isDeleted: false })
    .select("orderCode updatedAt confirmation.providerConfirmedAt").lean();
  if (!order) return;
  const subscription = await AgentOrderSubscription.findOne(scope).lean();
  if (!subscription) return;
  const completedAt = order.confirmation?.providerConfirmedAt;
  const lines = describeOrderProgress({ status: "completed", "confirmation.providerConfirmedAt": completedAt });
  await deliver(subscription, `order-event:completed:${orderId}`, `Cập nhật đơn ${order.orderCode}:\n${lines.join("\n")}`, completedAt ?? order.updatedAt);
}

// Directory chỉ định nguồn đọc; kết quả graph phải lấy từ checkpoint, không dùng cache dự phòng.
export async function restoreAgentSessionTracking(document: {
  _id: string; userId: string; engine?: SessionEngine; deletedAt?: Date | null; data?: AgentSession;
}, loadCustomerSession: (id: string, userId: string) => Promise<AgentSession> = async (id, userId) =>
  (await (await import("../ai/runtime/graph-host")).getCustomerGraphHost()).get(id, userId)) {
  if (document.deletedAt || document.engine === "langgraph-readonly") return;
  const session = document.engine === "langgraph-customer"
    ? await loadCustomerSession(document._id, document.userId) : document.data;
  if (!session || session.id !== document._id || session.userId !== document.userId) {
    throw new AppError("Nguồn phiên không khớp để khôi phục theo dõi tiến độ.", 409);
  }
  await restoreAgentProgressTracking(session);
}

export async function mergeAgentOrderMessages(session: AgentSession) {
  // Ẩn thông báo trung gian cũ khỏi chat, giữ nguyên bản ghi lịch sử trong database.
  session.conversation = session.conversation.filter((message) => message.role !== "assistant" || !intermediateRefundMessageId.test(message.id));
  try {
    const updates = await AgentOrderMessage.find({ sessionId: session.id, userId: session.userId })
      .sort({ createdAt: 1, _id: 1 }).lean();
    const existing = new Map(session.conversation.map((message) => [message.id, message]));
    for (const update of updates) {
      if (intermediateRefundMessageId.test(update._id)) continue;
      const previous = existing.get(update._id);
      if (previous) { previous.content = update.content; previous.choiceGroups = update.choiceGroups; continue; }
      session.conversation.push({
        id: update._id, role: "assistant", content: update.content, createdAt: update.createdAt.toISOString(),
        ...(update.choiceGroups?.length ? { choiceGroups: update.choiceGroups } : {}),
      });
    }
    session.conversation.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch { logger.warn("Chưa thể nạp cập nhật tiến độ; kết quả thao tác trong phiên vẫn được giữ nguyên.", { sessionId: session.id }); }
  return session;
}

const money = (value: unknown) => typeof value === "number" && Number.isFinite(value)
  ? `${value.toLocaleString("vi-VN")} đồng` : null;

export function describeRefundProgress(doc: Record<string, unknown>, status: unknown) {
  const labels: Record<string, string> = {
    requested: "Đã tiếp nhận yêu cầu hoàn tiền.", requesting: "Khoản hoàn tiền đang được xử lý.",
    pending: "Khoản hoàn tiền đang được xử lý.",
    failed: "Khoản hoàn tiền chưa xử lý thành công. Hệ thống sẽ tự động thử lại; bạn không cần gửi yêu cầu mới.",
    manual_review: "Khoản hoàn tiền cần bộ phận hỗ trợ kiểm tra. Mình sẽ cập nhật khi có kết quả.",
    succeeded: "Khoản hoàn tiền đã hoàn tất.",
  };
  if (typeof status !== "string" || !labels[status]) return [];
  const lines = [labels[status]];
  const amount = money(doc.amount);
  if (amount) lines.push(`Số tiền hoàn: ${amount}.`);
  if (doc.destination === "handigo_wallet") lines.push("Nơi nhận tiền: ví Handigo.");
  if (doc.destination === "source_account") lines.push("Nơi nhận tiền: tài khoản nguồn thanh toán.");
  return lines;
}

async function publishCaseChange(change: ChangeStreamDocument<Document>, doc: Document, fields: Document) {
  if (!("ns" in change) || !("coll" in change.ns)) return;
  const ticket = change.ns.coll === SupportTicket.collection.collectionName;
  const kind = ticket ? "ticket" : "complaint";
  let recipient: Recipient | null = await AgentCaseSubscription.findOne({ caseId: doc._id, kind }).lean();
  if (!recipient && doc.orderId) recipient = await AgentOrderSubscription.findOne({ orderId: doc.orderId }).lean();
  if (!recipient || (change.wallTime && change.wallTime < recipient.createdAt)) return;
  // Một đơn có thể có hồ sơ của cả thợ và khách; chỉ gửi hồ sơ do chính khách tạo.
  if (String(ticket ? doc.requesterId : doc.reporterId) !== recipient.userId
    || (!ticket && (doc.reporterRole !== "CUSTOMER" || doc.reportType !== "service_quality"))) return;
  if (doc.orderId && !await Order.exists({ _id: doc.orderId, customerId: recipient.userId, isDeleted: false })) return;
  const title = String(ticket ? doc.subject : doc.title).slice(0, 200);
  const lines: string[] = [];
  const labels: Record<string, string> = ticket
    ? { open: "Đã tiếp nhận yêu cầu hỗ trợ.", in_progress: "Yêu cầu hỗ trợ đang được xử lý.",
      waiting_user: "Bộ phận hỗ trợ đang chờ bạn phản hồi.", resolved: "Yêu cầu hỗ trợ đã được xử lý.",
      closed: "Yêu cầu hỗ trợ đã đóng.", cancelled: "Yêu cầu hỗ trợ đã hủy." }
    : { pending: "Đã tiếp nhận khiếu nại.", evidence_requested: "Khiếu nại cần bổ sung bằng chứng.",
      under_review: "Khiếu nại đang được xem xét.", resolved: "Báo cáo chất lượng dịch vụ đã được xử lý.", confirmed: "Báo cáo đã xác nhận vi phạm.",
      rejected: "Khiếu nại đã bị từ chối.", cancelled: "Khiếu nại đã hủy." };
  if (typeof fields.status === "string" && labels[fields.status]) lines.push(labels[fields.status]);
  for (const [key, label] of [["resolutionNote", "Kết quả xử lý"], ["requestedEvidenceNote", "Yêu cầu bổ sung"]]) {
    if (typeof fields[key] === "string" && fields[key].trim()) lines.push(`${label}: ${fields[key].slice(0, 3000)}`);
  }
  const at = change.wallTime ?? new Date();
  if (ticket) {
    // MongoDB có thể cập nhật cả mảng hoặc một phần tử; ID theo chỉ số ngăn gửi lại phản hồi cũ.
    const changed = change.operationType !== "update" || Object.keys(fields).some((key) => key === "responses" || key.startsWith("responses."));
    if (changed && Array.isArray(doc.responses)) for (const [index, response] of doc.responses.entries()) {
      if (response.responderRole !== "ADMIN" || typeof response.message !== "string"
        || new Date(response.respondedAt) < recipient.createdAt) continue;
      await deliver(recipient, `order-event:ticket:${doc._id}:response:${index}`,
        `Phản hồi hỗ trợ “${title}”:\n${response.message.slice(0, 3000)}\nBạn có thể phản hồi tại mục Hỗ trợ của tôi.`,
        new Date(response.respondedAt));
    }
  }
  if (!lines.length) return;
  const id = `order-event:${createHash("sha256").update(JSON.stringify(change._id)).digest("hex")}`;
  await deliver(recipient, id, `Cập nhật ${ticket ? "hỗ trợ" : "khiếu nại"} “${title}”:\n${lines.join("\n").slice(0, 5000)}\nXem chi tiết tại mục Hỗ trợ của tôi.`, at);
}

export async function publishAgentOrderChange(change: ChangeStreamDocument<Document>) {
  if (!["insert", "update", "replace"].includes(change.operationType) || !("fullDocument" in change)) return;
  const doc = change.fullDocument;
  if (!doc || doc.isDeleted) return;
  const fields = change.operationType === "update" ? change.updateDescription.updatedFields ?? {} : doc;
  if ([SupportTicket.collection.collectionName, Report.collection.collectionName].includes(change.ns.coll)) {
    await publishCaseChange(change, doc, fields);
    return;
  }
  const orderEvent = change.ns.coll === Order.collection.collectionName;
  const orderId = orderEvent ? doc._id : doc.orderId;
  if (!orderId) return;
  const subscription = await AgentOrderSubscription.findOne({ orderId }).lean();
  if (!subscription || (change.wallTime && change.wallTime < subscription.createdAt)) return;
  const order = await Order.findOne({ _id: orderId, customerId: subscription.userId, isDeleted: false })
    .select("orderCode status cancellation.reason cancellation.refundPolicy").lean();
  if (!order) return;
  let lines: string[] = [];
  if (orderEvent) {
    // Thanh toán và hoàn tiền lấy từ giao dịch, tránh lặp cùng mốc từ Order.
    const { paymentStatus: _payment, depositPaidAt: _deposit, ...progress } = fields;
    if (progress.status === "cancelled" || order.status === "cancelled" && (fields.cancellation || fields["cancellation.reason"])) {
      progress.status = "cancelled";
      progress.cancellation = fields.cancellation ?? order.cancellation;
    }
    lines = describeOrderProgress(progress);
    if (progress.status === "cancelled") {
      await deliver(subscription, `order-event:cancelled:${orderId}`, `Cập nhật đơn ${order.orderCode}:\n${lines.join("\n")}`, change.wallTime ?? new Date(), undefined, true);
      return;
    }
    if (progress.status === "completed") {
      await deliver(subscription, `order-event:completed:${orderId}`, `Cập nhật đơn ${order.orderCode}:\n${lines.join("\n")}`,
        doc.confirmation?.providerConfirmedAt ?? change.wallTime ?? new Date());
      return;
    }
  } else if (change.ns.coll === Payment.collection.collectionName) {
    if (fields.status === "paid") {
      const message = doc.paymentType === "inspection_deposit"
        ? "Đã thanh toán tiền cọc. Chi phí sau khảo sát trả trực tiếp cho thợ."
        : doc.paymentType === "remaining" ? "Thanh toán phần còn lại đã thành công." : "Đã thanh toán thành công.";
      if (doc.paymentType !== "remaining" && await updateBookingPayment(subscription, String(orderId), message)) return;
      await deliver(subscription, `order-event:payment:${doc._id}:paid`, `Cập nhật đơn ${order.orderCode}:\n${message}`, change.wallTime ?? new Date());
      return;
    }
    if (fields.status === "refunded") {
      // Chung ID với Refund theo paymentId; bản đầy đủ từ Refund sẽ bổ sung vào cùng tin.
      const refund = doc.metadata?.refund;
      lines = describeRefundProgress({ amount: refund?.amount,
        destination: refund?.destination ?? (doc.method === "wallet" ? "handigo_wallet" : undefined) }, "succeeded");
      await deliver(subscription, `order-event:refund:${doc._id}:succeeded`, `Cập nhật hoàn tiền đơn ${order.orderCode}:\n${lines.join("\n")}`, change.wallTime ?? new Date());
      return;
    }
    if (fields.status === "failed" && doc.metadata?.customerCancelledQr !== true
      && doc.failureReason === "Đã hủy PayOS để đổi phương thức thanh toán") return;
    if (fields.status === "failed") lines = [doc.metadata?.customerCancelledQr === true
      ? "Đã hủy giao dịch QR thanh toán. Đơn hàng được giữ theo thời hạn hiện tại; bạn có thể chọn thanh toán lại."
      : "Giao dịch thanh toán đã thất bại hoặc hết hạn. Vui lòng kiểm tra thanh toán trong chi tiết đơn hàng."];
    if (change.operationType === "insert" && doc.status === "pending") {
      const message = doc.method === "cash" ? "Đã chọn tiền mặt, chưa thanh toán. Bạn trả trực tiếp cho thợ." : "Đang chờ thanh toán.";
      if (await updateBookingPayment(subscription, String(orderId), message)) return;
      lines = [message];
    }
  } else if (change.ns.coll === Refund.collection.collectionName) {
    if (String(doc.customerId) !== subscription.userId) return;
    // Khách chỉ cần kết quả cuối hoặc mốc cần hỗ trợ; không phát từng lần xử lý/thử lại.
    if (!["succeeded", "manual_review"].includes(String(fields.status))) return;
    lines = describeRefundProgress(doc, fields.status);
    if (!lines.length) return;
    const stage = String(fields.status);
    await deliver(subscription, `order-event:refund:${stage === "succeeded" ? doc.paymentId ?? doc._id : doc._id}:${stage}`,
      `Cập nhật hoàn tiền đơn ${order.orderCode}:\n${lines.join("\n")}`, change.wallTime ?? new Date(), undefined, stage === "succeeded");
    return;
  } else if (change.ns.coll === RepairQuotation.collection.collectionName) {
    const labels: Record<string, string> = { pending: "Có báo giá mới đang chờ bạn xác nhận.",
      approved: "Báo giá đã được chấp nhận.", rejected: "Báo giá đã bị từ chối.",
      expired: "Báo giá đã hết hạn.", cancelled: "Báo giá đã được hủy." };
    if (typeof fields.status === "string" && labels[fields.status]) lines = [labels[fields.status]];
  }
  if (!lines.length) return;
  const id = `order-event:${createHash("sha256").update(JSON.stringify(change._id)).digest("hex")}`;
  const needsProviderChoice = orderEvent && (fields.bookingStatus === "rejected"
    || fields["reassignment.status"] === "awaiting_customer"
    || (fields.reassignment as { status?: string } | undefined)?.status === "awaiting_customer");
  await deliver(subscription, id, `Cập nhật đơn ${order.orderCode}:\n${lines.join("\n")}`, change.wallTime ?? new Date(),
    needsProviderChoice ? await orderProviderChoices(subscription.userId, String(orderId)) : undefined);
}

let stream: ChangeStream<Document> | null = null;
let running = false;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let registrationTimer: ReturnType<typeof setInterval> | null = null;
let restoring = false;

function snapshotChange(collection: string, doc: Document): ChangeStreamDocument<Document> {
  return {
    _id: { _data: `recovery:${collection}:${doc._id}:${new Date(doc.updatedAt).toISOString()}` },
    operationType: "replace", ns: { db: "", coll: collection },
    fullDocument: doc, wallTime: new Date(),
  } as unknown as ChangeStreamDocument<Document>;
}

async function recoverOrderDetails(userId: string, orderId: string) {
  const refunds = await Refund.find({ orderId, customerId: userId, isDeleted: false }).lean();
  for (const refund of refunds) await publishAgentOrderChange(snapshotChange(Refund.collection.collectionName, refund));
  // Hoàn về ví và giao dịch cũ có thể chỉ lưu trên Payment, không có bản ghi Refund.
  const refundedPayments = await Payment.find({ orderId, customerId: userId, status: "refunded", isDeleted: false }).lean();
  for (const payment of refundedPayments) await publishAgentOrderChange(snapshotChange(Payment.collection.collectionName, payment));
  const tickets = await SupportTicket.find({ orderId, requesterId: userId, isDeleted: false }).lean();
  for (const ticket of tickets) await publishAgentOrderChange(snapshotChange(SupportTicket.collection.collectionName, ticket));
  const complaints = await Report.find({ orderId, reporterId: userId, reporterRole: "CUSTOMER", reportType: "service_quality", isDeleted: false }).lean();
  for (const complaint of complaints) await publishAgentOrderChange(snapshotChange(Report.collection.collectionName, complaint));
}

async function restoreSavedTracking() {
  if (restoring || !running) return;
  restoring = true;
  try {
    // Cache graph có thể cũ sau crash; luôn nạp checkpoint cho các phiên nghiệp vụ còn hiệu lực.
    const sessions = mongoose.models.AiAgentSession;
    if (!sessions) return;
    for await (const document of sessions.find({ deletedAt: null, $or: [
      { engine: "langgraph-customer" },
      { engine: { $in: [null, "legacy"] }, "data.actions": { $elemMatch: {
        tool: { $in: ["create_booking", "create_support_ticket", "create_complaint"] }, status: "SUCCEEDED",
      } } },
    ] }).select("userId engine deletedAt data").lean().cursor()) {
      if (!running) break;
      try { await restoreAgentSessionTracking(document); }
      catch { logger.warn("Chưa thể khôi phục theo dõi của một phiên; sẽ thử lại ở chu kỳ tiếp theo."); }
    }
  } catch { logger.warn("Chưa thể khôi phục đăng ký theo dõi; sẽ thử lại ở chu kỳ tiếp theo."); }
  finally { restoring = false; }
}

async function recoverProgress() {
  for await (const subscription of AgentOrderSubscription.find().cursor()) {
    const order = await Order.findOne({ _id: subscription.orderId, customerId: subscription.userId, isDeleted: false }).lean();
    if (!order) continue;
    await deliver(subscription, `order-event:recovery:${order._id}:${order.updatedAt.toISOString()}`,
      `Đã kết nối lại theo dõi đơn ${order.orderCode}. Trạng thái hiện tại:\n${describeOrderProgress(order as unknown as Record<string, unknown>).join("\n")}`,
      new Date(), order.bookingStatus === "rejected" || order.reassignment?.status === "awaiting_customer"
        ? await orderProviderChoices(subscription.userId, String(order._id)) : undefined);
    await recoverOrderDetails(subscription.userId, String(subscription.orderId));
  }
  for await (const subscription of AgentCaseSubscription.find().cursor()) {
    const item = subscription.kind === "ticket"
      ? await SupportTicket.findOne({ _id: subscription.caseId, requesterId: subscription.userId, isDeleted: false }).lean()
      : await Report.findOne({ _id: subscription.caseId, reporterId: subscription.userId, reporterRole: "CUSTOMER", reportType: "service_quality", isDeleted: false }).lean();
    if (item) await publishAgentOrderChange(snapshotChange(subscription.kind === "ticket"
      ? SupportTicket.collection.collectionName : Report.collection.collectionName, item));
  }
  await AgentOrderCursor.deleteOne({ _id: CURSOR_ID });
}

async function watchProgress() {
  try {
    const db = mongoose.connection.db;
    if (!db || !running) return;
    const cursor = await AgentOrderCursor.findById(CURSOR_ID).lean();
    // Change stream chỉ phát sự kiện sau khi transaction commit, kể cả thanh toán qua webhook.
    const active = db.watch([{ $match: {
      "ns.coll": { $in: [Order.collection.collectionName, Payment.collection.collectionName, RepairQuotation.collection.collectionName,
        Refund.collection.collectionName, SupportTicket.collection.collectionName, Report.collection.collectionName] },
      operationType: { $in: ["insert", "update", "replace"] },
    } }], { fullDocument: "updateLookup", ...(cursor ? { resumeAfter: cursor.token as ResumeToken } : {}) });
    stream = active;
    for await (const change of active) {
      if (!running) break;
      await publishAgentOrderChange(change);
      // Lưu cursor sau tin nhắn; phát lại cùng sự kiện không tạo tin nhắn trùng.
      await AgentOrderCursor.updateOne({ _id: CURSOR_ID }, { $set: { token: change._id } },
        { upsert: true, runValidators: true });
    }
  } catch (error) {
    if (running) {
      logger.error("Không thể theo dõi tiến độ đơn của trợ lý; sẽ kết nối lại.", error);
      if (error instanceof Error && "code" in error && [260, 286].includes(Number(error.code))) {
        // Oplog đã hết thời gian lưu: bổ sung trạng thái hiện tại rồi mở luồng mới.
        await recoverProgress().catch((recoveryError: unknown) =>
          logger.error("Chưa thể khôi phục trạng thái đơn của trợ lý.", recoveryError));
      }
    }
  } finally {
    await stream?.close().catch(() => undefined);
    stream = null;
    if (running) {
      retryTimer = setTimeout(() => void watchProgress(), 5000);
      retryTimer.unref();
    }
  }
}

export function startAgentOrderProgressMonitor() {
  if (running) return;
  running = true;
  void restoreSavedTracking();
  registrationTimer = setInterval(() => void restoreSavedTracking(), 30_000);
  registrationTimer.unref();
  void watchProgress();
}

export async function stopAgentOrderProgressMonitor() {
  running = false;
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  if (registrationTimer) clearInterval(registrationTimer);
  registrationTimer = null;
  await stream?.close();
}
