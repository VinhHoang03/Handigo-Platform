import { z } from "zod";

export const callIdSchema = z.object({
  callId: z.string().uuid("Mã cuộc gọi không hợp lệ"),
});

export const callSignalSchema = callIdSchema
  .extend({
    description: z
      .object({
        type: z.enum(["offer", "answer"]),
        sdp: z.string().min(1).max(20000),
      })
      .optional(),
    candidate: z
      .object({
        candidate: z.string().max(2000),
        sdpMid: z.string().max(100).nullish(),
        sdpMLineIndex: z.number().int().min(0).max(100).nullish(),
      })
      .optional(),
  })
  .refine(
    (data) => Boolean(data.description) !== Boolean(data.candidate),
    "Tín hiệu cuộc gọi không hợp lệ",
  );
