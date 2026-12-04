import { randomUUID } from "node:crypto";
import type { Model, Types } from "mongoose";
import { sendNotificationEmail } from "../utils/mail";
import { createLogger } from "../utils/logger";

interface EmailJob {
  _id: Types.ObjectId;
  to: string;
  subject: string;
  text: string;
  html: string;
  attempts: number;
}

const maxAttempts = 5;
const leaseMs = 5 * 60_000;

export function createNotificationEmailQueue<T extends EmailJob>(
  model: Model<T>,
  scope: string,
  label: string,
  messageId: (job: T) => string,
) {
  const logger = createLogger(scope);
  let timer: ReturnType<typeof setInterval> | undefined;
  let activeRun: Promise<void> | undefined;

  async function process() {
    // Thu hồi công việc đã hết lượt thử nếu tiến trình dừng ở lần gửi cuối cùng.
    await model.updateMany({ status: "processing", attempts: { $gte: maxAttempts }, nextAttemptAt: { $lte: new Date() } },
      { $set: { status: "failed", leaseId: null } }, { runValidators: true });
    for (let index = 0; index < 10; index += 1) {
      const leaseId = randomUUID();
      const job = await model.findOneAndUpdate({
        status: { $in: ["pending", "processing"] }, attempts: { $lt: maxAttempts },
        nextAttemptAt: { $lte: new Date() },
      }, { $set: { status: "processing", leaseId, nextAttemptAt: new Date(Date.now() + leaseMs) },
        $inc: { attempts: 1 } }, { returnDocument: "after", sort: { nextAttemptAt: 1 }, runValidators: true });
      if (!job) return;
      const ownership = { _id: job._id, status: "processing", leaseId };
      try {
        await sendNotificationEmail({ to: job.to, subject: job.subject, text: job.text, html: job.html, messageId: messageId(job) });
      } catch {
        // Lỗi SMTP thô có thể chứa địa chỉ email hoặc thông tin xác thực.
        const failed = job.attempts >= maxAttempts;
        await model.updateOne(ownership, { $set: {
          status: failed ? "failed" : "pending", leaseId: null,
          nextAttemptAt: new Date(Date.now() + 60_000 * 2 ** (job.attempts - 1)),
        } }, { runValidators: true });
        logger.warn(failed ? `Email ${label} đã hết số lần thử, cần kiểm tra để gửi lại.`
          : `Gửi email ${label} thất bại, hệ thống sẽ thử lại.`,
        { jobId: String(job._id), attempts: job.attempts });
        continue;
      }
      await model.updateOne(ownership, { $set: { status: "sent", sentAt: new Date(), leaseId: null } }, { runValidators: true });
    }
  }

  async function start() {
    if (timer) return;
    await model.init();
    if (timer) return;
    const tick = () => {
      if (activeRun) return;
      activeRun = process().catch(() => {
        logger.error(`Không thể xử lý hàng đợi email ${label}; hệ thống sẽ kiểm tra lại ở lượt kế tiếp.`);
      }).finally(() => { activeRun = undefined; });
    };
    timer = setInterval(tick, 15_000);
    timer.unref();
    tick();
  }

  async function stop() {
    if (timer) clearInterval(timer);
    timer = undefined;
    await activeRun;
  }

  return { process, start, stop };
}
