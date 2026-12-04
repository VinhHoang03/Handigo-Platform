import { z } from "zod";
import { knowledgeSourceTopics } from "../ai/knowledge/ingestion/chunker";

export const knowledgeDocumentId = z.string().regex(/^[a-f0-9]{64}$/, "Mã tài liệu không hợp lệ.");
export const previewKnowledgeUploadSchema = z.object({
  title: z.string().trim().min(1, "Hãy nhập tiêu đề tài liệu.").max(200),
  topic: z.enum(knowledgeSourceTopics),
  documentId: knowledgeDocumentId.optional(),
}).strict();
export const publishKnowledgeUploadSchema = z.object({
  previewId: z.uuid("Mã bản xem trước không hợp lệ."),
}).strict();
export const knowledgeListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
});
