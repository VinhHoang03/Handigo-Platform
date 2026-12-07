import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { z } from "zod";
import { AiKnowledgeDocument, AiKnowledgeJob, AiKnowledgeUpload, AiKnowledgeVersion } from "../models/aiKnowledge.model";
import { KnowledgeRepository } from "../ai/knowledge/knowledge.repository";
import { knowledgeHash, loadKnowledgeConfig } from "../ai/knowledge/knowledge.config";
import { prepareKnowledgeSource } from "../ai/knowledge/ingestion/chunker";
import { extractKnowledgeUpload } from "../ai/knowledge/ingestion/extract-upload";
import { requireKnowledgeIndexes } from "../ai/knowledge/retrieval/atlas-retriever";
import { createEmbeddingProvider } from "../ai/knowledge/embeddings/embedding-provider";
import { AppError } from "../utils/appError";
import type { previewKnowledgeUploadSchema } from "../validations/adminKnowledge.validator";

const adminSources = /^handigo\/admin\//;
const repository = new KnowledgeRepository();
const pageSize = 15;
let uploadIndexes: Promise<void> | undefined;

export async function listKnowledgeUploads(page: number) {
  const config = loadKnowledgeConfig();
  const filter = { sourceKey: adminSources };
  const [documents, total] = await Promise.all([
    AiKnowledgeDocument.find(filter).sort({ updatedAt: -1, _id: -1 }).skip((page - 1) * pageSize).limit(pageSize),
    AiKnowledgeDocument.countDocuments(filter),
  ]);
  const ids = documents.flatMap((row) => [
    ...(row.requests?.values() ?? []), ...(row.publications?.values() ?? []),
  ]);
  const [versions, jobs] = await Promise.all([
    AiKnowledgeVersion.find({ _id: { $in: ids } }).select("source.title source.topic source.source approvedAt").lean(),
    AiKnowledgeJob.find({ generation: config.generation, versionId: { $in: ids } }).select("versionId status").lean(),
  ]);
  const items = documents.map((row) => {
    const requested = row.requests?.get(config.generation);
    const published = row.publications?.get(config.generation);
    const previous = [...(row.requests?.values() ?? [])].pop();
    const latest = versions.find((item) => item._id === (requested ?? published ?? previous));
    const job = jobs.find((item) => item.versionId === requested);
    return { id: row._id, title: latest?.source.title ?? "Tài liệu đã tải lên", topic: latest?.source.topic,
      filename: latest?.source.source, approvedAt: latest?.approvedAt,
      published: row.status === "active" && Boolean(published),
      status: row.status === "revoked" ? "revoked" : job?.status ?? "unindexed" };
  });
  return { items, page, totalPages: Math.max(1, Math.ceil(total / pageSize)), enabled: config.enabled };
}

export async function previewKnowledgeUpload(adminId: string, input: z.infer<typeof previewKnowledgeUploadSchema>, file?: Express.Multer.File) {
  if (!file) throw new AppError("Hãy chọn tệp PDF hoặc Word (.docx).", 400);
  const config = loadKnowledgeConfig();
  const existing = input.documentId ? await AiKnowledgeDocument.findOne({ _id: input.documentId, sourceKey: adminSources }) : null;
  if (input.documentId && !existing) throw new AppError("Không tìm thấy tài liệu cần thay thế.", 404);
  if (existing?.status === "revoked") throw new AppError("Tài liệu đã bị thu hồi.", 409);
  const extracted = await extractKnowledgeUpload(file);
  const source = prepareKnowledgeSource({
    sourceKey: existing?.sourceKey ?? `handigo/admin/${randomUUID()}`,
    title: input.title, topic: input.topic, path: "/ho-tro",
    source: file.originalname.replace(/[\x00-\x1f\x7f]/g, "").trim().slice(0, 200) || "Tài liệu do quản trị viên cung cấp",
    effectiveFrom: new Date().toISOString(), content: extracted.content,
  }, config).source;
  uploadIndexes ??= AiKnowledgeUpload.createIndexes().then(() => undefined).catch((error: unknown) => {
    uploadIndexes = undefined;
    throw error;
  });
  await uploadIndexes;
  const previewId = randomUUID();
  await AiKnowledgeUpload.create({ _id: previewId, adminId, baseVersion: existing?.requests?.get(config.generation) ?? null,
    source, expiresAt: new Date(Date.now() + 30 * 60_000) });
  return { previewId, title: source.title, topic: source.topic, filename: source.source, ...extracted };
}

export async function publishKnowledgeUpload(adminId: string, previewId: string) {
  const config = loadKnowledgeConfig();
  if (!config.enabled) throw new AppError("Kho kiến thức AI đang tắt trên máy chủ.", 409);
  createEmbeddingProvider(config);
  await requireKnowledgeIndexes(config);
  return mongoose.connection.transaction(async (session) => {
    const draft = await AiKnowledgeUpload.findOne({ _id: previewId, adminId, expiresAt: { $gt: new Date() } }).session(session);
    if (!draft) throw new AppError("Bản xem trước đã hết hạn. Vui lòng tải tệp lại.", 409);
    const prepared = prepareKnowledgeSource(draft.source, config);
    const current = await AiKnowledgeDocument.findById(prepared.documentId).session(session);
    if (current?.status === "revoked") throw new AppError("Tài liệu đã bị thu hồi.", 409);
    const requested = current?.requests?.get(config.generation) ?? null;
    if (requested === prepared.versionId) return { id: prepared.documentId };
    if (requested !== draft.baseVersion) throw new AppError("Tài liệu đã thay đổi. Hãy tải bản thay thế lên lại.", 409);
    await repository.enqueue(prepared, config, adminId, session);
    return { id: prepared.documentId };
  });
}

export async function revokeKnowledgeUpload(id: string) {
  const updated = await AiKnowledgeDocument.updateOne({ _id: id, sourceKey: adminSources },
    { $set: { status: "revoked" } }, { runValidators: true });
  if (!updated.matchedCount) throw new AppError("Không tìm thấy tài liệu.", 404);
}

export async function retryKnowledgeUpload(id: string) {
  const config = loadKnowledgeConfig();
  if (!config.enabled) throw new AppError("Kho kiến thức AI đang tắt trên máy chủ.", 409);
  const document = await AiKnowledgeDocument.findOne({ _id: id, sourceKey: adminSources, status: "active" });
  const versionId = document?.requests?.get(config.generation);
  if (!versionId) throw new AppError("Không tìm thấy phiên bản có thể xử lý lại.", 404);
  createEmbeddingProvider(config);
  await requireKnowledgeIndexes(config);
  await repository.retry(knowledgeHash(`${versionId}:${config.generation}`));
}
