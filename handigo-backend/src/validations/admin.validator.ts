import { z } from "zod";

export const updateUserStatusSchema = z.object({
  status: z.enum(["active", "locked"]),
});

export const adminEntityIdParamSchema = z.object({
  id: z.string().regex(/^[0-9a-fA-F]{24}$/, "ID không hợp lệ"),
});

export const adminUserListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  keyword: z.string().trim().max(100).optional(),
  role: z.enum(["CUSTOMER", "PROVIDER", "ADMIN"]).optional(),
  status: z.enum(["active", "locked"]).optional(),
});

export const adminOrderListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  keyword: z.string().trim().max(100).optional(),
  status: z.enum(["created", "accepted", "in_progress", "completed", "cancelled"]).optional(),
  paymentStatus: z.enum(["unpaid", "partially_paid", "paid", "refunded"]).optional(),
  paymentMethod: z.enum(["wallet", "bank", "cash"]).optional(),
  orderType: z.enum(["normal", "urgent", "scheduled", "recurring"]).optional(),
  optionId: z.string().regex(/^[0-9a-fA-F]{24}$/, "ID hạng mục không hợp lệ").optional(),
  fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày bắt đầu không hợp lệ").optional(),
  toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày kết thúc không hợp lệ").optional(),
}).refine((value) => !value.fromDate || !value.toDate || value.fromDate <= value.toDate, {
  message: "Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.",
  path: ["toDate"],
});

export {
  providerApplicationIdParamSchema,
  providerApplicationListQuerySchema,
  reviewProviderApplicationSchema,
} from "./providerApplication.validator";
