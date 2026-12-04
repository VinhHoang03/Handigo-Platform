import mongoose, { ClientSession, Types } from "mongoose";
import { AppError } from "../utils/appError";
import { Report } from "../models/report.model";
import { Session } from "../models/session.model";
import { SupportTicket } from "../models/supportTicket.model";
import { Order } from "../models/order.model";
import { Provider } from "../models/provider.model";
import { PenaltyType, Violation } from "../models/violation.model";
import User from "../models/user.model";
import { disconnectUserSockets } from "../sockets/socketServer";
import { normalizeRestrictedFeature } from "./penaltyPolicy.service";
import { enqueueViolationEmail } from "./violationEmail.service";
import { notifyComplaintPenalty } from "./complaintNotification.service";
import { COMPLAINT_RESPONSE_HOURS, getComplaintResponseDueAt } from "../utils/complaintResponse";

interface Query {
  page?: string | number;
  limit?: string | number;
  status?: string;
  severity?: string;
  sourceType?: string;
  userId?: string;
}

interface CreateViolationPayload {
  userId?: string;
  sourceType: "REPORT" | "COMPLAINT" | "SUPPORT_TICKET";
  sourceId: string;
  orderId?: string;
  violationType: string;
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  reason: string;
  adminDecision: string;
  penalty: {
    type: PenaltyType;
    feature?: string | null;
    durationDays?: number | null;
    note?: string | null;
  };
}

const assertObjectId = (id: string, fieldName: string) => {
  if (!Types.ObjectId.isValid(id)) {
    throw new AppError(`${fieldName} không hợp lệ`, 400);
  }
};

const getPagination = (query: Query = {}) => {
  const page = Math.max(Number(query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(query.limit) || 10, 1), 50);
  return { page, limit, skip: (page - 1) * limit };
};

const populateViolation = () => [
  { path: "userId", select: "fullName email avatar role status" },
  { path: "relatedReportId", select: "title status reportType targetType" },
  { path: "relatedComplaintId", select: "title status orderId" },
  { path: "relatedSupportTicketId", select: "subject status category priority" },
  { path: "orderId", select: "orderCode status" },
  { path: "handledBy", select: "fullName email" },
];

const resolveSource = async (payload: CreateViolationPayload, session: ClientSession) => {
  assertObjectId(payload.sourceId, "Source id");
  if (payload.userId) assertObjectId(payload.userId, "Người dùng vi phạm");
  if (payload.orderId) assertObjectId(payload.orderId, "Đơn dịch vụ");

  if (payload.sourceType === "REPORT") {
    const report = await Report.findOneAndUpdate(
      { _id: payload.sourceId, isDeleted: false }, { $inc: { __v: 1 } },
      { session, returnDocument: "after", runValidators: true },
    );
    if (!report) throw new AppError("Không tìm thấy báo cáo", 404);
    if (["cancelled", "rejected"].includes(report.status)) throw new AppError("Báo cáo đã hủy hoặc từ chối, không thể tạo vi phạm", 400);
    if (report.isCustomerNoShow && report.status !== "confirmed") {
      throw new AppError("Vui lòng chấp thuận báo cáo khách vắng mặt và xử lý hỗ trợ trước khi tạo vi phạm.", 409);
    }
    if (report.createdViolationId) {
      throw new AppError("Báo cáo đã có bản ghi vi phạm", 400);
    }
    if (report.reportType === "service_quality" && !report.targetResponse &&
      Date.now() < getComplaintResponseDueAt(report.createdAt).getTime()) {
      throw new AppError(`Chưa thể phạt: người bị khiếu nại còn trong hạn ${COMPLAINT_RESPONSE_HOURS} giờ phản hồi.`, 409);
    }
    if (payload.userId && !new Types.ObjectId(payload.userId).equals(report.targetUserId)) {
      throw new AppError("Người dùng vi phạm không khớp với đối tượng bị báo cáo.", 400);
    }
    if (payload.orderId && !new Types.ObjectId(payload.orderId).equals(report.orderId)) {
      throw new AppError("Đơn dịch vụ không khớp với báo cáo.", 400);
    }
    if (report.orderId && !await Order.exists({ _id: report.orderId, isDeleted: false }).session(session)) {
      throw new AppError("Không tìm thấy đơn dịch vụ của báo cáo.", 404);
    }
    return {
      source: report,
      userId: report.targetUserId?.toString(),
      orderId: report.orderId?.toString(),
      relatedReportId: report._id as Types.ObjectId,
      relatedComplaintId: null,
      relatedSupportTicketId: null,
    };
  }

  const ticket = await SupportTicket.findOne({ _id: payload.sourceId, isDeleted: false }).session(session);
  if (!ticket) throw new AppError("Không tìm thấy yêu cầu hỗ trợ", 404);
  if (["resolved", "closed", "cancelled"].includes(ticket.status)) {
    throw new AppError("Yêu cầu hỗ trợ đã kết thúc, không thể tạo vi phạm. Vui lòng mở lại yêu cầu hợp lệ trước khi xử lý.", 400);
  }
  if (ticket.createdViolationId) {
    throw new AppError("Yêu cầu hỗ trợ đã có bản ghi vi phạm", 400);
  }
  if (payload.orderId && !new Types.ObjectId(payload.orderId).equals(ticket.orderId)) {
    throw new AppError("Đơn dịch vụ không khớp với yêu cầu hỗ trợ.", 400);
  }
  const relatedUserIds = new Set([ticket.requesterId.toString()]);
  if (ticket.orderId) {
    const order = await Order.findOne({ _id: ticket.orderId, isDeleted: false })
      .select("customerId providerId").session(session);
    if (!order) throw new AppError("Không tìm thấy đơn dịch vụ của yêu cầu hỗ trợ.", 404);
    relatedUserIds.add(order.customerId.toString());
    if (order.providerId) {
      const provider = await Provider.findOne({ _id: order.providerId, isDeleted: false }).select("userId").session(session);
      if (provider) relatedUserIds.add(provider.userId.toString());
    }
  }
  if (payload.userId && !relatedUserIds.has(new Types.ObjectId(payload.userId).toHexString())) {
    throw new AppError("Người dùng vi phạm không liên quan đến yêu cầu hỗ trợ.", 400);
  }
  return {
    source: ticket,
    userId: payload.userId,
    orderId: ticket.orderId?.toString(),
    relatedReportId: null,
    relatedComplaintId: null,
    relatedSupportTicketId: ticket._id as Types.ObjectId,
  };
};

const applyPenalty = async (userId: string, penaltyType: PenaltyType, violationId: Types.ObjectId, session: ClientSession) => {
  if (penaltyType === "WARNING") return;
  if (
    penaltyType === "TEMPORARY_SUSPEND" ||
    penaltyType === "PERMANENT_BAN" ||
    penaltyType === "account_locked" ||
    penaltyType === "provider_suspended"
  ) {
    const user = await User.findOneAndUpdate({ _id: userId, isDeleted: false },
      { $inc: { __v: 1 } }, { session, returnDocument: "after", runValidators: true }).select("+temporaryLockId");
    if (!user) throw new AppError("Không tìm thấy người dùng vi phạm", 404);
    if (penaltyType === "TEMPORARY_SUSPEND") {
      if (user.status === "active" || user.temporaryLockId) user.temporaryLockId = violationId;
    } else user.set("temporaryLockId", undefined);
    user.status = "locked";
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
    // Chỉ đổi trạng thái khóa; dữ liệu cũ thiếu email không được chặn quyết định xử lý.
    await user.save({ session, validateModifiedOnly: true });
    await Session.updateMany({ userId, revokedAt: null }, { revokedAt: new Date() }, { session, runValidators: true });
  }
};

const getPenaltyEndAt = (penalty: CreateViolationPayload["penalty"]) => {
  if (!["TEMPORARY_SUSPEND", "RESTRICT_ORDER_RECEIVING"].includes(penalty.type) || !penalty.durationDays) return null;
  return new Date(Date.now() + penalty.durationDays * 24 * 60 * 60 * 1000);
};

export const createViolation = async (adminId: string, payload: CreateViolationPayload) => {
  assertObjectId(adminId, "Admin id");
  if (payload.penalty.type === "RESTRICT_FEATURE") {
    const feature = normalizeRestrictedFeature(payload.penalty.feature ?? "");
    if (!feature) throw new AppError("Chức năng bị hạn chế không được hỗ trợ.", 400);
    payload = { ...payload, penalty: { ...payload.penalty, feature } };
  }
  if (payload.sourceType === "COMPLAINT") {
    const report = await Report.findOne({ _id: payload.sourceId, reportType: "service_quality", isDeleted: false });
    if (!report) throw new AppError("Không tìm thấy khiếu nại", 404);
    payload = { ...payload, sourceType: "REPORT" };
  }
  const result = await mongoose.connection.transaction(async (session) => {
    const source = await resolveSource(payload, session);
    const userId = source.userId;

    if (!userId) {
      throw new AppError("Cần chọn người dùng vi phạm", 400);
    }
    assertObjectId(userId, "User id");

    const violatedUser = await User.findOne({ _id: userId, isDeleted: false }).select("_id role email fullName").session(session);
    if (!violatedUser) throw new AppError("Không tìm thấy người dùng vi phạm", 404);
    if (violatedUser.role === "ADMIN") {
      throw new AppError("Không thể tạo vi phạm cho tài khoản quản trị trong phiên bản này", 400);
    }

    const now = new Date();
    const [violation] = await Violation.create([{
      userId,
      sourceType: payload.sourceType,
      sourceId: payload.sourceId,
      relatedReportId: source.relatedReportId,
      relatedComplaintId: source.relatedComplaintId,
      relatedSupportTicketId: source.relatedSupportTicketId,
      orderId: source.orderId ? new Types.ObjectId(source.orderId) : null,
      violationType: payload.violationType,
      severity: payload.severity,
      penaltyType: payload.penalty.type,
      penalty: payload.penalty,
      handledBy: adminId,
      reason: payload.reason,
      adminDecision: payload.adminDecision,
      note: payload.penalty.note ?? null,
      startAt: now,
      endAt: getPenaltyEndAt(payload.penalty),
      appliedAt: now,
    }], { session });

    await applyPenalty(userId, payload.penalty.type, violation._id as Types.ObjectId, session);
    await enqueueViolationEmail(violation, violatedUser, session);

    if (payload.sourceType === "REPORT") {
      await Report.findByIdAndUpdate(
        payload.sourceId,
        {
          status: "confirmed",
          handledBy: adminId,
          handledAt: now,
          reviewNote: payload.reason,
          resolutionNote: payload.adminDecision,
          createdViolationId: violation._id,
        },
        { runValidators: true, session },
      );
    } else {
      await SupportTicket.findByIdAndUpdate(
        payload.sourceId,
        {
          $inc: { __v: 1 },
          status: "resolved",
          assignedAdminId: adminId,
          resolvedBy: adminId,
          resolvedAt: now,
          resolutionNote: payload.adminDecision,
          createdViolationId: violation._id,
        },
        { runValidators: true, session },
      );
    }

    return { violationId: violation._id, userId,
      complaint: source.relatedReportId ? source.source as unknown as Parameters<typeof notifyComplaintPenalty>[0] : null };
  });
  if (result.complaint) await notifyComplaintPenalty(result.complaint, payload.penalty.type, payload.penalty.durationDays);
  if (["TEMPORARY_SUSPEND", "PERMANENT_BAN", "account_locked", "provider_suspended"].includes(payload.penalty.type)) {
    disconnectUserSockets(result.userId);
  }
  return Violation.findById(result.violationId).populate(populateViolation());
};

export const getAdminViolations = async (query: Query = {}) => {
  const { page, limit, skip } = getPagination(query);
  const filter: Record<string, unknown> = { isDeleted: false };

  if (query.status) filter.status = query.status;
  if (query.severity) filter.severity = query.severity;
  if (query.sourceType) filter.sourceType = query.sourceType;
  if (query.userId && Types.ObjectId.isValid(query.userId)) filter.userId = query.userId;

  const [items, total] = await Promise.all([
    Violation.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate(populateViolation()),
    Violation.countDocuments(filter),
  ]);

  return {
    items,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
};

export const getAdminViolationById = async (violationId: string) => {
  assertObjectId(violationId, "Violation id");
  const violation = await Violation.findOne({ _id: violationId, isDeleted: false }).populate(
    populateViolation(),
  );
  if (!violation) throw new AppError("Không tìm thấy bản ghi vi phạm", 404);
  return violation;
};

export const getMyViolations = async (userId: string, query: Query = {}) => {
  assertObjectId(userId, "User id");
  const { page, limit, skip } = getPagination(query);
  const filter: Record<string, unknown> = { userId, isDeleted: false };
  if (query.status) filter.status = query.status;
  if (query.severity) filter.severity = query.severity;

  const [items, total] = await Promise.all([
    Violation.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate(populateViolation()),
    Violation.countDocuments(filter),
  ]);

  return {
    items,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
};
