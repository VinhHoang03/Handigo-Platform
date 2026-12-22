import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import mongoose from "mongoose";
import { z } from "zod";
import { createLogger } from "../../utils/logger";
import { ProviderHttpError } from "../llm/providers/provider-http";
import type { LLMProvider } from "../llm/llm.interface";
import { measureCustomerStage } from "./customer-runtime-metrics";

const minuteMs = 60_000;
const dayMs = 86_400_000;
const logger = createLogger("CustomerAiCapacity");

const limitsSchema = z.object({
  concurrent: z.coerce.number().int().min(1).max(100).default(6),
  requestsPerMinute: z.coerce.number().int().min(1).max(2400).default(60),
  tokensPerMinute: z.coerce.number().int().min(1).max(50_000_000).default(250_000),
  tokensPerDay: z.coerce.number().int().min(1).max(1_000_000_000).default(5_000_000),
  queueSize: z.coerce.number().int().min(1).max(200).default(24),
  waitMs: z.coerce.number().int().min(0).max(5000).default(1200),
});
type Limits = z.infer<typeof limitsSchema>;
type Reservation = { id: string; tokens: number; activeUntil: number; expiresAt: number; day: number };
type Capacity = { _id: string; requests: Reservation[]; day: number; dayTokens: number; blockedUntil: number };

function collection() {
  const db = mongoose.connection.db;
  if (!db) throw new Error("Chưa kết nối kho điều tiết AI.");
  return db.collection<Capacity>("ai_customer_provider_capacity");
}

async function reserve(provider: string, id: string, tokens: number, callTimeoutMs: number, limits: Limits) {
  const update = [
    { $set: { now: { $toLong: "$$NOW" } } },
    { $set: {
      requests: { $filter: { input: { $ifNull: ["$requests", []] }, cond: { $gt: ["$$this.expiresAt", "$now"] } } },
      today: { $floor: { $divide: ["$now", dayMs] } },
      blockedUntil: { $ifNull: ["$blockedUntil", 0] },
    } },
    { $set: { dayTokens: { $cond: [{ $eq: ["$day", "$today"] }, "$dayTokens", 0] } } },
    { $set: { allowed: { $and: [
      { $lte: ["$blockedUntil", "$now"] },
      { $lt: [{ $size: "$requests" }, limits.requestsPerMinute] },
      { $lt: [{ $size: { $filter: { input: "$requests", cond: { $gt: ["$$this.activeUntil", "$now"] } } } }, limits.concurrent] },
      { $lte: [{ $add: [{ $sum: "$requests.tokens" }, tokens] }, limits.tokensPerMinute] },
      { $lte: [{ $add: ["$dayTokens", tokens] }, limits.tokensPerDay] },
    ] } } },
    { $set: {
      requests: { $cond: ["$allowed", { $concatArrays: ["$requests", [{
        id, tokens, day: "$today", activeUntil: { $add: ["$now", callTimeoutMs + 5000] },
        expiresAt: { $add: ["$now", Math.max(minuteMs, callTimeoutMs + 5000)] },
      }]] }, "$requests"] },
      day: "$today",
      dayTokens: { $cond: ["$allowed", { $add: ["$dayTokens", tokens] }, "$dayTokens"] },
    } },
    { $unset: ["now", "today", "allowed"] },
  ];
  const options = { returnDocument: "after" as const, projection: { requests: { $elemMatch: { id } }, blockedUntil: 1 }, timeoutMS: 800 };
  try {
    return await collection().findOneAndUpdate({ _id: provider }, update, { ...options, upsert: true });
  } catch (error) {
    // Hai tiến trình có thể đồng thời khởi tạo tài liệu đầu tiên của nhà cung cấp.
    if ((error as { code?: number })?.code !== 11000) throw error;
    return collection().findOneAndUpdate({ _id: provider }, update, options);
  }
}

async function settle(provider: string, entry: Reservation, actualTokens: number, sent: boolean, cooldownMs: number) {
  await collection().updateOne({ _id: provider, requests: { $elemMatch: { id: entry.id, activeUntil: { $gt: 0 } } } }, [
    { $set: {
      requests: sent ? { $map: { input: "$requests", in: { $cond: [
        { $eq: ["$$this.id", entry.id] },
        { $mergeObjects: ["$$this", { tokens: actualTokens, activeUntil: 0, expiresAt: { $add: [{ $toLong: "$$NOW" }, minuteMs] } }] },
        "$$this",
      ] } } } : { $filter: { input: "$requests", cond: { $ne: ["$$this.id", entry.id] } } },
      dayTokens: { $cond: [{ $eq: ["$day", entry.day] }, { $add: ["$dayTokens", actualTokens - entry.tokens] }, "$dayTokens"] },
      blockedUntil: cooldownMs ? { $max: ["$blockedUntil", { $add: [{ $toLong: "$$NOW" }, cooldownMs] }] } : "$blockedUntil",
    } },
  ], { timeoutMS: 800 });
}

let waiting = 0;

export async function withCustomerAiCapacity<T>(provider: string, tokens: number, timeoutMs: number, signal: AbortSignal,
  run: (reportUsage: (tokens: number) => void) => Promise<T>, env: NodeJS.ProcessEnv = process.env): Promise<T> {
  signal.throwIfAborted();
  if (env.AI_AGENT_CAPACITY_ENABLED === "false") return run(() => {});
  const config = limitsSchema.safeParse({
    concurrent: env.AI_AGENT_MAX_CONCURRENT, requestsPerMinute: env.AI_AGENT_REQUESTS_PER_MINUTE,
    tokensPerMinute: env.AI_AGENT_TOKENS_PER_MINUTE, tokensPerDay: env.AI_AGENT_TOKENS_PER_DAY,
    queueSize: env.AI_AGENT_QUEUE_SIZE, waitMs: env.AI_AGENT_QUEUE_WAIT_MS,
  });
  if (!config.success) {
    logger.error("Cấu hình điều tiết tải trợ lý không hợp lệ.");
    throw new ProviderHttpError(429);
  }
  const limits = config.data;
  if (waiting >= limits.queueSize || tokens > Math.min(limits.tokensPerMinute, limits.tokensPerDay)) throw new ProviderHttpError(429);

  const id = randomUUID();
  const deadline = performance.now() + limits.waitMs;
  let entry: Reservation | undefined;
  waiting++;
  try {
    entry = await measureCustomerStage("provider_admission", async () => {
      do {
        signal.throwIfAborted();
        const result = await reserve(provider, id, tokens, timeoutMs, limits).catch(() => {
          logger.warn("Chưa thể kiểm tra hạn mức dùng chung của trợ lý.");
          throw new ProviderHttpError(429);
        });
        const granted = result?.requests?.[0];
        if (granted) return granted;
        const remaining = deadline - performance.now();
        if (remaining <= 0 || (result?.blockedUntil ?? 0) > Date.now()) break;
        await delay(Math.min(remaining, 150 + Math.floor(Math.random() * 100)), undefined, { signal });
      } while (performance.now() < deadline);
      throw new ProviderHttpError(429);
    });
  } finally {
    waiting--;
  }
  let sent = false;
  let actualTokens = tokens;
  let cooldownMs = 0;
  try {
    signal.throwIfAborted();
    sent = true;
    return await run((reported) => {
      if (Number.isSafeInteger(reported) && reported > 0) actualTokens = reported;
    });
  } catch (error) {
    if (error instanceof ProviderHttpError && error.status === 429) cooldownMs = error.retryAfterMs ?? 15_000;
    throw error;
  } finally {
    await settle(provider, entry, sent ? actualTokens : 0, sent, cooldownMs).catch(() => {
      logger.warn("Chưa thể cập nhật mức dùng AI; giữ hạn mức đã dự trữ đến khi hết hạn.");
    });
  }
}

export function limitCustomerModel(delegate: LLMProvider, provider: string, outputTokens: number, timeoutMs: number,
  env: NodeJS.ProcessEnv): LLMProvider {
  return { generate(request) {
    const { signal, onUsage, ...input } = request;
    // Ước lượng thận trọng từ số byte UTF-8, cộng phần giao thức và trần đầu ra.
    const tokens = Buffer.byteLength(JSON.stringify(input)) + 1024 + outputTokens;
    return measureCustomerStage("provider_model_attempt", () => withCustomerAiCapacity(provider, tokens, timeoutMs, signal,
      (report) => measureCustomerStage("provider_model", () => delegate.generate({
        ...request, onUsage(usage) {
          report(usage.inputTokens + usage.outputTokens);
          onUsage?.(usage);
        },
      })), env));
  } };
}
