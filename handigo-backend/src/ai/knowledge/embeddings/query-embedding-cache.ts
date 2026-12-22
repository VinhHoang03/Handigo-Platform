import { recordCustomerCache } from "../../runtime/customer-runtime-metrics";
import { knowledgeHash } from "../knowledge.config";
import type { EmbeddingProvider } from "./embedding-provider";

// Chỉ lưu vector của cụm từ công khai đã duyệt, không lưu truy vấn tự do của khách.
const publicQueries = new Set([
  "phương thức thanh toán", "cách thanh toán", "thanh toán payos", "thanh toán qua ví handigo",
  "gửi yêu cầu hỗ trợ", "cách liên hệ handigo", "xem đơn đã đặt", "lịch sử đặt dịch vụ",
  "cách đặt dịch vụ", "cách hủy đơn", "điều hòa rò nước", "điều hòa chảy nước",
]);
const ttlMs = 10 * 60_000;
const maxEntries = 128;
const cache = new Map<string, { vector: number[]; expiresAt: number }>();
type PendingEmbedding = { controller: AbortController; promise: Promise<number[]>; waiters: number };
const pendingEmbeddings = new Map<string, PendingEmbedding>();

async function readPending(key: string, pending: PendingEmbedding, signal: AbortSignal) {
  pending.waiters++;
  let onAbort: () => void = () => {};
  try {
    return [[...await new Promise<number[]>((resolve, reject) => {
      onAbort = () => reject(signal.reason);
      signal.addEventListener("abort", onAbort, { once: true });
      pending.promise.then(resolve, reject);
      if (signal.aborted) onAbort();
    })]];
  } finally {
    signal.removeEventListener("abort", onAbort);
    if (--pending.waiters === 0 && pendingEmbeddings.get(key) === pending) {
      pendingEmbeddings.delete(key);
      pending.controller.abort();
    }
  }
}

export function cacheQueryEmbeddings(provider: EmbeddingProvider): EmbeddingProvider {
  return {
    generation: provider.generation,
    async embed(texts, purpose, signal) {
      const query = texts[0]?.normalize("NFC").trim().toLocaleLowerCase("vi-VN");
      if (purpose !== "query" || texts.length !== 1 || !query || !publicQueries.has(query)) {
        return provider.embed(texts, purpose, signal);
      }

      signal.throwIfAborted();
      const key = knowledgeHash(`${provider.generation}:${query}`);
      const entry = cache.get(key);
      if (entry && entry.expiresAt > Date.now()) {
        recordCustomerCache("query_embedding", true);
        return [[...entry.vector]];
      }

      const inFlight = pendingEmbeddings.get(key);
      recordCustomerCache("query_embedding", Boolean(inFlight));
      if (inFlight) return readPending(key, inFlight, signal);
      if (entry) cache.delete(key);
      if (pendingEmbeddings.size >= maxEntries) return provider.embed([query], purpose, signal);
      const controller = new AbortController();
      const pending: PendingEmbedding = { controller, waiters: 0, promise: provider.embed([query], purpose, controller.signal)
        .then(([vector]) => {
          controller.signal.throwIfAborted();
          const oldest = cache.keys().next().value;
          if (cache.size >= maxEntries && oldest !== undefined) cache.delete(oldest);
          cache.set(key, { vector, expiresAt: Date.now() + ttlMs });
          return vector;
        }).finally(() => {
          if (pendingEmbeddings.get(key) === pending) pendingEmbeddings.delete(key);
        }),
      };
      pendingEmbeddings.set(key, pending);
      return readPending(key, pending, signal);
    },
  };
}
