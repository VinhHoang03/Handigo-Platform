import api from "@/api/client";
import { unwrap } from "@/api/response";

export const knowledgeTopicLabels = {
  overview: "Giới thiệu Handigo",
  booking: "Đặt dịch vụ",
  payment: "Thanh toán",
  cancellation: "Hủy đơn và hoàn tiền",
  complaint: "Khiếu nại",
  support: "Hỗ trợ",
  account: "Tài khoản và địa chỉ",
  repair: "Tư vấn sửa chữa",
} as const;

export type KnowledgeTopic = keyof typeof knowledgeTopicLabels;
type KnowledgeStatus = "pending" | "running" | "ready" | "failed" | "superseded" | "revoked" | "unindexed";
export interface KnowledgeDocument {
  id: string;
  title: string;
  topic?: KnowledgeTopic;
  filename?: string;
  published: boolean;
  status: KnowledgeStatus;
}
export interface KnowledgePage {
  items: KnowledgeDocument[];
  page: number;
  totalPages: number;
  enabled: boolean;
}
export interface KnowledgePreview {
  previewId: string;
  title: string;
  topic: KnowledgeTopic;
  filename: string;
  content: string;
  usedOcr: boolean;
}

const base = "/system-configs/ai-knowledge";
export const adminKnowledgeApi = {
  list: async (page: number, signal: AbortSignal) =>
    unwrap<KnowledgePage>(await api.get(`${base}/documents`, { params: { page }, signal })),
  preview: async (file: File, title: string, topic: KnowledgeTopic, documentId?: string) => {
    const data = new FormData();
    data.append("file", file);
    data.append("title", title);
    data.append("topic", topic);
    if (documentId) data.append("documentId", documentId);
    return unwrap<KnowledgePreview>(await api.post(`${base}/preview`, data, {
      headers: { "Content-Type": "multipart/form-data" },
      timeout: 90_000,
    }));
  },
  publish: async (previewId: string) =>
    unwrap<{ id: string }>(await api.post(`${base}/publish`, { previewId })),
  retry: async (id: string) => { await api.post(`${base}/${id}/retry`); },
  revoke: async (id: string) => { await api.post(`${base}/${id}/revoke`); },
};
