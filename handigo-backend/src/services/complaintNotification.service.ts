import { Types } from "mongoose";
import type { ReportStatus, ReportType } from "../models/report.model";
import type { PenaltyType } from "../models/violation.model";
import { COMPLAINT_RESPONSE_HOURS } from "../utils/complaintResponse";
import { createLogger } from "../utils/logger";
import { createNotificationRecord } from "./notification.service";

const logger = createLogger("ComplaintNotification");

interface ComplaintRef {
  _id: unknown;
  reportType: ReportType;
  title: string;
  reporterId: Types.ObjectId;
  targetUserId?: Types.ObjectId | null;
}

const penaltyLabels: Partial<Record<PenaltyType, string>> = {
  WARNING: "Cảnh cáo", TEMPORARY_SUSPEND: "Tạm khóa tài khoản", PERMANENT_BAN: "Khóa vĩnh viễn",
  RESTRICT_FEATURE: "Hạn chế tính năng", RESTRICT_ORDER_RECEIVING: "Hạn chế nhận đơn",
  RESTRICT_CHAT: "Hạn chế trò chuyện", RESTRICT_VOUCHER: "Hạn chế voucher",
};

const statusMessages: Partial<Record<ReportStatus, { title: string; reporter: string; target: string }>> = {
  under_review: { title: "Khiếu nại đang được xem xét",
    reporter: "Quản trị viên đang xem xét khiếu nại của bạn.",
    target: "Quản trị viên đang xem xét khiếu nại liên quan đến bạn." },
  evidence_requested: { title: "Khiếu nại cần bổ sung bằng chứng",
    reporter: "Quản trị viên đề nghị bạn bổ sung bằng chứng.",
    target: "Khiếu nại liên quan đến bạn đang chờ bổ sung bằng chứng." },
  confirmed: { title: "Khiếu nại đã được xác nhận",
    reporter: "Khiếu nại của bạn đã được xác nhận.",
    target: "Khiếu nại liên quan đến bạn đã được xác nhận." },
  rejected: { title: "Khiếu nại đã bị từ chối",
    reporter: "Khiếu nại của bạn không được chấp nhận.",
    target: "Khiếu nại liên quan đến bạn đã bị từ chối. Bạn không bị xử lý." },
  resolved: { title: "Khiếu nại đã kết thúc",
    reporter: "Khiếu nại của bạn đã được giải quyết.",
    target: "Khiếu nại liên quan đến bạn đã được giải quyết." },
};

const send = async (userId: Types.ObjectId, title: string, content: string, reportId: unknown) => {
  try {
    await createNotificationRecord({ userId, type: "SYSTEM", title, content, data: { reportId } },
      { emitRealtime: true });
  } catch (error) {
    // Quyết định đã được lưu; lỗi thông báo không được làm thao tác bị báo thất bại.
    logger.warn("Chưa gửi được thông báo khiếu nại.", { reportId, userId, error });
  }
};

const sendBoth = (report: ComplaintRef, title: string, reporter: string, target: string) => Promise.all([
  send(report.reporterId, title, `${reporter} Hồ sơ: ${report.title}`, report._id),
  ...(report.targetUserId ? [send(report.targetUserId, title, `${target} Hồ sơ: ${report.title}`, report._id)] : []),
]);

export const notifyComplaintTarget = async (report: ComplaintRef) => {
  if (report.reportType !== "service_quality" || !report.targetUserId) return;
  await send(report.targetUserId, "Bạn có khiếu nại mới",
    `Vui lòng phản hồi trong ${COMPLAINT_RESPONSE_HOURS} giờ để quản trị viên xem xét. Hồ sơ: ${report.title}`, report._id);
};

export const notifyComplaintStatus = async (report: ComplaintRef, status: ReportStatus) => {
  const message = statusMessages[status];
  if (report.reportType !== "service_quality" || !message) return;
  await sendBoth(report, message.title, message.reporter, message.target);
};

export const notifyComplaintPenalty = async (report: ComplaintRef, penaltyType: PenaltyType, durationDays?: number | null) => {
  if (report.reportType !== "service_quality") return;
  const penalty = `${penaltyLabels[penaltyType] ?? penaltyType}${durationDays ? ` ${durationDays} ngày` : ""}`;
  await sendBoth(report, "Khiếu nại đã được xử lý",
    `Quản trị viên đã áp dụng hình thức "${penalty}" với bên bị khiếu nại.`,
    `Bạn bị áp dụng hình thức "${penalty}" theo quyết định xử lý khiếu nại.`);
};
