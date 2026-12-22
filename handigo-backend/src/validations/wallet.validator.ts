import { z } from "zod";

export const objectIdSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, "ID không hợp lệ");

export const walletTransactionTypeSchema = z.enum([
  "deposit",
  "payment",
  "refund",
  "provider_earning",
  "provider_weekly_reward",
  "platform_fee",
  "withdraw",
  "withdraw_rejected",
  "adjustment",
]);

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const walletTransactionQuerySchema = paginationQuerySchema
  .extend({
    type: walletTransactionTypeSchema.optional(),
    direction: z.enum(["in", "out"], { error: "Chiều giao dịch không hợp lệ." }).optional(),
    status: z.literal("success", { error: "Trạng thái giao dịch không hợp lệ." }).optional(),
    groupSettlements: z.preprocess(
      (value) => value === "true" ? true : value === "false" ? false : value,
      z.boolean({ error: "Tùy chọn gộp quyết toán phải là giá trị đúng hoặc sai." }).optional(),
    ),
    fromDate: z.coerce.date().optional(),
    toDate: z.coerce.date().optional(),
  })
  .refine(
    (query) =>
      !query.fromDate || !query.toDate || query.fromDate <= query.toDate,
    {
      path: ["toDate"],
      message: "Ngày kết thúc phải từ ngày bắt đầu trở đi",
    },
  );

export const adminWalletListQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(100).optional(),
  sortByBalance: z.enum(["asc", "desc"]).default("desc"),
});

export const providerIdParamSchema = z.object({
  providerId: objectIdSchema,
});

export const walletDepositOrderCodeParamSchema = z.object({
  orderCode: z.string().trim().regex(/^\d+$/, "orderCode không hợp lệ"),
});

export const adminWalletAdjustmentSchema = z.object({
  amount: z.coerce.number().positive("Số tiền phải lớn hơn 0"),
  direction: z.enum(["in", "out"]),
  reason: z
    .string()
    .trim()
    .min(1, "Lý do điều chỉnh là bắt buộc")
    .max(500, "Lý do điều chỉnh không được vượt quá 500 ký tự"),
});

export const walletDepositSchema = z.object({
  amount: z.coerce.number().int("So tien phai la so nguyen").positive("So tien phai lon hon 0"),
  returnUrl: z.string().url("returnUrl không hợp lệ").optional(),
  cancelUrl: z.string().url("cancelUrl không hợp lệ").optional(),
});

export type WalletTransactionQuery = z.infer<typeof walletTransactionQuerySchema>;
export type AdminWalletListQuery = z.infer<typeof adminWalletListQuerySchema>;
export type AdminWalletAdjustmentInput = z.infer<typeof adminWalletAdjustmentSchema>;
export type WalletDepositInput = z.infer<typeof walletDepositSchema>;
