import { Types } from "mongoose";
import { Report, ReportStatus } from "../models/report.model";
import { Violation } from "../models/violation.model";
import { AppError } from "../utils/appError";
import { COMPLAINT_RESPONSE_HOURS, getComplaintResponseDueAt } from "../utils/complaintResponse";

const OPEN_STATUSES: ReportStatus[] = ["pending", "under_review", "evidence_requested"];
const REPEAT_WINDOW_DAYS = 90;

const complaintFilter = (userId: string) => ({
  targetUserId: new Types.ObjectId(userId), reportType: "service_quality" as const, isDeleted: false,
});

// Chỉ trả thông tin người bị khiếu nại cần biết, không lộ người gửi hay ghi chú nội bộ.
const toTargetView = (report: any) => {
  const ownerIds = [String(report.reporterId), String(report.targetUserId)];
  const responseDueAt = getComplaintResponseDueAt(report.createdAt);
  const order = report.orderId as { _id?: Types.ObjectId; orderCode?: string; status?: string } | null;
  const violation = report.createdViolationId as { penaltyType?: string; endAt?: Date | null } | null;
  return {
    _id: report._id,
    title: report.title,
    description: report.description,
    status: report.status,
    order: order?.orderCode ? { _id: order._id, orderCode: order.orderCode, status: order.status } : null,
    evidenceUrls: [
      ...(report.evidenceImages ?? []),
      ...(report.evidenceFiles ?? [])
        .filter((file: any) => !file.uploadedBy || ownerIds.includes(String(file.uploadedBy)))
        .map((file: any) => file.url),
    ],
    createdAt: report.createdAt,
    responseDueAt,
    targetResponse: report.targetResponse ?? null,
    canRespond: !report.targetResponse && OPEN_STATUSES.includes(report.status) && Date.now() < responseDueAt.getTime(),
    penalty: violation?.penaltyType ? { type: violation.penaltyType, endAt: violation.endAt ?? null } : null,
  };
};

const targetPopulate = [
  { path: "orderId", select: "orderCode status" },
  { path: "createdViolationId", select: "penaltyType endAt" },
];

export const getComplaintsAgainstMe = async (userId: string, query: { page?: unknown; limit?: unknown } = {}) => {
  const page = Math.max(Number(query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(query.limit) || 10, 1), 50);
  const filter = { ...complaintFilter(userId), status: { $ne: "cancelled" as const } };
  const [items, total] = await Promise.all([
    Report.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate(targetPopulate).lean(),
    Report.countDocuments(filter),
  ]);
  return { items: items.map(toTargetView), pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
};

export const respondToComplaint = async (
  userId: string, reportId: string, payload: { note: string; images?: string[] },
) => {
  const earliest = new Date(Date.now() - COMPLAINT_RESPONSE_HOURS * 60 * 60 * 1000);
  // Điều kiện nằm trong cùng lệnh ghi để mỗi khiếu nại chỉ nhận một phản hồi.
  const updated = await Report.findOneAndUpdate(
    { _id: reportId, ...complaintFilter(userId), status: { $in: OPEN_STATUSES }, targetResponse: null,
      createdAt: { $gt: earliest } },
    { $set: { targetResponse: { note: payload.note, images: payload.images ?? [], respondedAt: new Date() } },
      $inc: { __v: 1 } },
    { returnDocument: "after", runValidators: true },
  ).populate(targetPopulate).lean();
  if (updated) return toTargetView(updated);

  const current = await Report.findOne({ _id: reportId, ...complaintFilter(userId) }).lean();
  if (!current) throw new AppError("Không tìm thấy khiếu nại", 404);
  if (current.targetResponse) throw new AppError("Bạn đã phản hồi khiếu nại này", 409);
  if (!OPEN_STATUSES.includes(current.status)) throw new AppError("Khiếu nại đã kết thúc, không thể phản hồi", 409);
  throw new AppError(`Đã quá hạn ${COMPLAINT_RESPONSE_HOURS} giờ để phản hồi khiếu nại`, 409);
};

export const getPenaltyContext = async (reportId: string) => {
  const report = await Report.findOne({ _id: reportId, isDeleted: false }).lean();
  if (!report) throw new AppError("Không tìm thấy báo cáo", 404);
  const isServiceComplaint = report.reportType === "service_quality";
  const responseDueAt = getComplaintResponseDueAt(report.createdAt);
  const recentViolationCount = report.targetUserId
    ? await Violation.countDocuments({ userId: report.targetUserId, isDeleted: false,
      createdAt: { $gte: new Date(Date.now() - REPEAT_WINDOW_DAYS * 24 * 60 * 60 * 1000) } })
    : 0;
  return {
    isServiceComplaint,
    responseDueAt,
    awaitingResponse: isServiceComplaint && !report.targetResponse && Date.now() < responseDueAt.getTime(),
    recentViolationCount,
    repeatWindowDays: REPEAT_WINDOW_DAYS,
  };
};
