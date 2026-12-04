import { ClientSession } from "mongoose";
import { ViolationEmail } from "../models/violationEmail.model";
import { IViolation } from "../models/violation.model";
import { buildViolationEmail } from "../utils/violationEmail";
import { createLogger } from "../utils/logger";
import { createNotificationEmailQueue } from "./notificationEmailQueue";

const logger = createLogger("ViolationEmail");

export const enqueueViolationEmail = async (
  violation: IViolation,
  user: { email?: string | null; fullName?: string | null },
  session: ClientSession,
) => {
  // Một số tài khoản cũ chỉ có số điện thoại; không chặn quyết định xử lý vì thiếu email.
  if (!user.email?.trim()) {
    logger.warn("Không thể tạo email vi phạm vì tài khoản chưa có email.", { violationId: String(violation._id) });
    return;
  }
  await ViolationEmail.create([{
    violationId: violation._id,
    userId: violation.userId,
    to: user.email.trim(),
    ...buildViolationEmail(violation, user.fullName || "", String(violation._id)),
  }], { session });
};

export const {
  process: processViolationEmails,
  start: startViolationEmailMonitor,
  stop: stopViolationEmailMonitor,
} = createNotificationEmailQueue(ViolationEmail, "ViolationEmail", "vi phạm",
  (job) => `<violation-${job.violationId}@handigo.notification>`);
