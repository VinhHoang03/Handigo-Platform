import { z } from "zod";
import type { AgentQuotationService } from "../../services/agentQuotation.service";
import type { AgentBookingHistoryService } from "../../services/agentBookingHistory.service";

const money = (amount: number) => `${amount.toLocaleString("vi-VN")} đ`;
const states: Record<string, string> = { pending: "đang chờ", processing: "đang xử lý", succeeded: "đã hoàn thành",
  success: "đã hoàn thành", failed: "chưa thành công", cancelled: "đã hủy", approved: "đã duyệt", saved: "đã lưu", rejected: "đã từ chối", expired: "hết hiệu lực" };
const destination = (value: string | null) => value === "handigo_wallet" ? "ví Handigo"
  : value === "source_account" ? "tài khoản thanh toán ban đầu" : "chưa xác định đích nhận";

export function quotationReply(result: Awaited<ReturnType<typeof AgentQuotationService.get>>) {
  const q = result.quotation;
  if (!q) return `Đơn ${result.orderCode}: ${result.note}`;
  return [
    `Báo giá ${q.code} của đơn ${result.orderCode}: ${states[q.status] ?? "cần kiểm tra trạng thái"}.`,
    ...q.items.map((item) => `• ${item.title}: ${item.quantity} × ${money(item.unitPrice)} = ${money(item.totalPrice)}${item.description ? ` — ${item.description}` : ""}`),
    q.discountAmount > 0 ? `Trước giảm: ${money(q.subtotalAmount)}. Giảm: ${money(q.discountAmount)}. Tổng: ${money(q.finalAmount)}.` : `Tổng báo giá: ${money(q.finalAmount)}.`,
    `Cọc thực trả được khấu trừ: ${money(q.paidDeposit)}.`,
    ["cancelled", "rejected", "expired"].includes(q.status) || result.orderStatus === "cancelled"
      ? "Báo giá/đơn đã ngừng thực hiện. Không cần trả thêm theo báo giá này."
      : `Còn cần thanh toán: ${money(q.remainingDirectPaymentAmount)}.`,
    q.systemPaidAmount > 0 ? `Đã thanh toán báo giá qua hệ thống: ${money(q.systemPaidAmount)}.` : "",
    q.directPaymentConfirmedAt ? `Thợ ghi nhận đã nhận ${money(q.directPaymentConfirmedAmount ?? 0)}. Nếu chưa đúng, vui lòng liên hệ hỗ trợ.` : "",
    q.remainingDirectPaymentAmount > 0 ? "Sau khi đơn hoàn thành, có thể thanh toán phần còn lại bằng Ví Handigo hoặc PayOS, hoặc trả trực tiếp cho thợ."
      : "Không thanh toán thêm khoản đã được ghi nhận đầy đủ.",
    result.canRequestRejection ? "Muốn từ chối báo giá? Bạn có thể xem phí hủy và tiền hoàn trước khi xác nhận." : "",
  ].filter(Boolean).join("\n");
}

export function refundReply(result: Awaited<ReturnType<typeof AgentBookingHistoryService.refunds>>) {
  return [
    `Khoản hoàn của đơn ${result.orderCode}:`,
    result.policy ? `Theo chính sách: đã trả ${money(result.policy.paidAmount)}, phí hủy ${money(result.policy.cancellationFee)}, dự kiến hoàn ${money(result.policy.refundAmount)}.` : "Chưa có thông tin chính sách hoàn trên đơn.",
    ...result.refunds.map((refund) => `• ${money(refund.amount)} — ${states[refund.status] ?? "cần kiểm tra trạng thái"}, về ${destination(refund.destination)}.`),
    ...result.walletTransactions.map((tx) => `• Giao dịch ví ${tx.transactionCode}: ${money(tx.amount)} — ${states[tx.status] ?? "cần kiểm tra trạng thái"}.`),
    ...result.payments.filter((p) => p.legacyRefund).map((p) => `• Dữ liệu hoàn của thanh toán cũ: ${p.legacyRefund?.amount !== undefined ? money(p.legacyRefund.amount) : "chưa có số tiền"} — ${states[p.legacyRefund?.status ?? ""] ?? "chưa có bằng chứng hoàn thành"}, về ${destination(p.legacyRefund?.destination ?? null)}.`),
    !result.refunds.length && !result.walletTransactions.length && !result.payments.some((p) => p.legacyRefund)
      ? "Chưa ghi nhận giao dịch hoàn tiền thành công." : "",
    "Khoản hoàn và giao dịch ví có thể trùng nhau, không cộng dồn. Chỉ trạng thái thành công mới xác nhận đã hoàn tiền.",
    "Cần đối chiếu? Bạn có thể mở chi tiết đơn hoặc liên hệ hỗ trợ.",
  ].filter(Boolean).join("\n");
}

const number = (value: number) => value.toLocaleString("vi-VN");
const dateTime = (value: string) => new Date(value).toLocaleString("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
});
const dated = z.string().refine((value) => Number.isFinite(Date.parse(value)));
const paging = z.object({ page: z.number(), totalPages: z.number() });
const caseSummary = z.object({ title: z.string().optional(), statusLabel: z.string(), orderCode: z.string().nullish() });
const heading = (label: string, rows: string[], pagination?: z.infer<typeof paging>) => !rows.length
  ? `Không có ${label.toLocaleLowerCase("vi-VN")} phù hợp trên trang này.`
  : [`${label}:`, ...rows.slice(0, 10).map((row) => `• ${row.slice(0, 300)}`),
    ...(rows.length > 10 ? [`Đang hiển thị 10/${rows.length} mục của trang này.`] : []), ...(pagination && pagination.totalPages > 1
    ? [`Trang ${pagination.page}/${pagination.totalPages}.`] : [])].join("\n");

function mapRead<T>(schema: z.ZodType<T>, format: (data: T) => string) {
  return (result: unknown) => {
    const parsed = schema.safeParse(result);
    return parsed.success ? format(parsed.data) : undefined;
  };
}

const walletTypes: Record<string, string> = { deposit: "Nạp ví", payment: "Thanh toán", refund: "Hoàn tiền",
  withdraw: "Rút tiền", withdraw_rejected: "Hoàn lại khoản rút", adjustment: "Điều chỉnh" };
const orderStates: Record<string, string> = { created: "Chờ xử lý", accepted: "Thợ đã nhận", in_progress: "Đang thực hiện",
  completed: "Đã hoàn thành", cancelled: "Đã hủy" };
const formatters: Record<string, (result: unknown) => string | undefined> = {
  get_wallet_history: mapRead(z.object({ items: z.array(z.object({ type: z.string(), amount: z.number(), direction: z.enum(["in", "out"]),
    status: z.string(), createdAt: dated })), pagination: paging }), ({ items, pagination }) => heading("Giao dịch ví", items.map((item) =>
    `${dateTime(item.createdAt)} · ${walletTypes[item.type] ?? "Giao dịch"} · ${item.direction === "out" ? "−" : "+"}${money(item.amount)} (${states[item.status] ?? "cần kiểm tra trạng thái"})`), pagination)),
  get_my_rewards: mapRead(z.object({ balance: z.number() }), ({ balance }) => `Bạn đang có **${number(balance)} điểm thưởng**.`),
  get_reward_history: mapRead(z.object({ items: z.array(z.object({ points: z.number(), description: z.string().optional(), createdAt: dated })),
    page: z.number(), totalPages: z.number() }), (result) => heading("Giao dịch điểm thưởng", result.items.map((item) =>
    `${dateTime(item.createdAt)} · ${item.description?.slice(0, 140) || "Thay đổi điểm"} · ${number(item.points)} điểm`), result)),
  get_my_reward_vouchers: mapRead(z.object({ items: z.array(z.object({ code: z.string(), name: z.string(), status: z.string().optional(),
    reservedOrderId: z.string().nullish() })), page: z.number(), totalPages: z.number() }), (result) => heading("Voucher của bạn", result.items.map((voucher) =>
    `${voucher.code} · ${voucher.name}${voucher.reservedOrderId ? " · Đang giữ cho một đơn" : voucher.status?.toLowerCase() === "expired" ? " · Đã hết hạn" : ""}`), result)
    + (result.items.length ? "\nVoucher áp dụng được hay không còn tùy điều kiện của từng đơn." : "")),
  get_addresses: mapRead(z.array(z.object({ fullAddress: z.string(), ward: z.string().optional(), province: z.string().optional(),
    isDefault: z.boolean().optional() })), (rows) => heading("Địa chỉ đã lưu", rows.map((row) =>
    `${[...new Set([row.fullAddress, row.ward, row.province].filter(Boolean))].join(", ")}${row.isDefault ? " · Mặc định" : ""}`))),
  get_my_bookings: mapRead(z.array(z.object({ orderCode: z.string(), status: z.string() })), (rows) => heading("Đơn gần đây", rows.map((row) =>
    `${row.orderCode} · ${orderStates[row.status] ?? "Cần kiểm tra trạng thái"}`))),
  search_services: mapRead(z.array(z.object({ name: z.string() })), (rows) => heading("Dịch vụ phù hợp", rows.map((row) => row.name))),
  get_price: mapRead(z.object({ serviceName: z.string(), serviceType: z.enum(["fixed_price", "variable_price"]), amount: z.number(),
    depositAmount: z.number().optional() }), (result) => result.serviceType === "fixed_price"
    ? `${result.serviceName}: **${money(result.amount)}** theo lựa chọn đã kiểm tra.`
    : `${result.serviceName}: ${result.depositAmount === undefined ? "chưa xác định được tiền đặt cọc" : `tiền đặt cọc **${money(result.depositAmount)}**`}. Giá sửa chữa cuối cùng cần báo giá sau khảo sát.`),
  get_available_times: mapRead(z.object({ times: z.array(z.object({ time: dated, hasCandidate: z.boolean() })), note: z.string() }),
    (result) => `${heading("Khung giờ đã kiểm tra", result.times.map((item) => `${dateTime(item.time)} · ${item.hasCandidate ? "Có thợ phù hợp" : "Chưa có thợ phù hợp"}`))}\n${result.note}`),
  get_my_support_tickets: mapRead(z.object({ items: z.array(caseSummary), pagination: paging }), ({ items, pagination }) =>
    heading("Yêu cầu hỗ trợ", items.map((item) => `${item.title ?? "Yêu cầu hỗ trợ"} · ${item.statusLabel}`), pagination)),
  get_my_complaints: mapRead(z.object({ items: z.array(caseSummary), pagination: paging }), ({ items, pagination }) =>
    heading("Khiếu nại", items.map((item) => `${item.title ?? "Khiếu nại"} · ${item.statusLabel}${item.orderCode ? ` · Đơn ${item.orderCode}` : ""}`), pagination)),
  get_support_ticket: mapRead(caseSummary, (item) => `Yêu cầu hỗ trợ${item.title ? ` “${item.title}”` : ""}: ${item.statusLabel}. Bạn có thể xem phản hồi trong mục Hỗ trợ của tôi.`),
  get_complaint: mapRead(caseSummary, (item) => `Khiếu nại${item.title ? ` “${item.title}”` : ""}: ${item.statusLabel}. Bạn có thể xem chi tiết trong mục Khiếu nại của tôi.`),
};

export const hasBookingReadFormatter = (tool: string) => Object.prototype.hasOwnProperty.call(formatters, tool);

export function formatBookingRead(tool: string, result: unknown) {
  const message = hasBookingReadFormatter(tool) ? formatters[tool](result) : undefined;
  return message ? { message, state: "WAITING_USER_INPUT" as const } : undefined;
}
