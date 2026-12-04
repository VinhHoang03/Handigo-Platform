import type { ClientSession } from "mongoose";
import { z } from "zod";
import User from "../models/user.model";
import type { IProviderApplication } from "../models/providerApplication.model";
import { ProviderApplicationEmail } from "../models/providerApplicationEmail.model";
import { buildProviderApplicationEmail } from "../utils/providerApplicationEmail";
import { createLogger } from "../utils/logger";
import { createNotificationEmailQueue } from "./notificationEmailQueue";

const logger = createLogger("ProviderApplicationEmail");
const recipientEmail = z.email();

export async function enqueueProviderApplicationEmail(
  application: Pick<IProviderApplication, "_id" | "userId" | "applicationType">,
  review: { status: "approved" | "rejected"; rejectionReason?: string; rejectionNotes?: string },
  actionUrl: string,
  session: ClientSession,
) {
  const owner = await User.findOne({ _id: application.userId, isDeleted: false })
    .select("email fullName").session(session).lean();
  const email = recipientEmail.safeParse(owner?.email?.trim());
  if (!email.success) {
    logger.warn("Không thể gửi kết quả xét duyệt vì tài khoản chưa có email hợp lệ.", { applicationId: String(application._id) });
    return;
  }
  await ProviderApplicationEmail.create([{
    applicationId: application._id,
    userId: application.userId,
    to: email.data,
    ...buildProviderApplicationEmail({ ...review, applicationType: application.applicationType,
      applicationId: String(application._id), fullName: owner?.fullName ?? "", actionUrl }),
  }], { session });
}

export const {
  start: startProviderApplicationEmailMonitor,
  stop: stopProviderApplicationEmailMonitor,
} = createNotificationEmailQueue(ProviderApplicationEmail, "ProviderApplicationEmail", "kết quả xét duyệt hồ sơ",
  (job) => `<provider-application-${job._id}@handigo.notification>`);
