import { z } from "zod";
import { adminDashboardQuerySchema } from "./adminDashboard.validator";

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[0-9a-fA-F]{24}$/, "Mã định danh không hợp lệ");

const dateStringSchema = z
  .string()
  .trim()
  .refine((value) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(value);
    if (!match || Number.isNaN(Date.parse(value))) return false;
    const [, year, month, day] = match;
    const date = new Date(0);
    date.setUTCFullYear(Number(year), Number(month) - 1, Number(day));
    return Number(year) > 0 && date.getUTCFullYear() === Number(year)
      && date.getUTCMonth() === Number(month) - 1 && date.getUTCDate() === Number(day);
  }, {
    message: "Ngày không hợp lệ",
  });

const startOfToday = () => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return today;
};

const endOfToday = () => {
  const today = new Date();
  today.setHours(23, 59, 59, 999);
  return today;
};

const validateDateRange = (
  payload: { issuedAt?: string; expiresAt?: string },
  ctx: z.RefinementCtx,
) => {
  const issuedAt = payload.issuedAt ? new Date(payload.issuedAt) : undefined;
  const expiresAt = payload.expiresAt ? new Date(payload.expiresAt) : undefined;
  const today = startOfToday();

  if (issuedAt && issuedAt > endOfToday()) {
    ctx.addIssue({
      code: "custom",
      path: ["issuedAt"],
      message: "Ngày cấp không được sau ngày hiện tại",
    });
  }
  if (expiresAt && expiresAt < today) {
    ctx.addIssue({
      code: "custom",
      path: ["expiresAt"],
      message: "Tài liệu đã hết hạn",
    });
  }
  if (issuedAt && expiresAt && expiresAt <= issuedAt) {
    ctx.addIssue({
      code: "custom",
      path: ["expiresAt"],
      message: "Ngày hết hạn phải sau ngày cấp",
    });
  }
};

const validateDateOfBirth = (
  payload: { dateOfBirth?: string },
  ctx: z.RefinementCtx,
) => {
  if (payload.dateOfBirth && new Date(payload.dateOfBirth) > endOfToday()) {
    ctx.addIssue({
      code: "custom",
      path: ["dateOfBirth"],
      message: "Ngày sinh không được sau ngày hiện tại",
    });
  }
};

const optionalText = (max: number) => z.string().trim().max(max).optional();
const imageUrlSchema = z.string().trim().url().max(2000);

const identityFields = {
  type: z.enum(["cccd", "passport"]),
  documentNumber: z.string().trim().max(50),
  fullName: z.string().trim().max(120),
  issuedPlace: optionalText(200),
  issuedAt: dateStringSchema.optional(),
  expiresAt: dateStringSchema.optional(),
  dateOfBirth: dateStringSchema.optional(),
  gender: z.enum(["male", "female", "other"]).optional(),
  nationality: optionalText(120),
  placeOfOrigin: optionalText(300),
  placeOfResidence: optionalText(300),
  frontImageUrl: imageUrlSchema.optional(),
  backImageUrl: imageUrlSchema.optional(),
  passportImageUrl: imageUrlSchema.optional(),
};

const identityDocumentSchema = z
  .object({
    ...identityFields,
    documentNumber: identityFields.documentNumber.min(1),
    fullName: identityFields.fullName.min(1),
  })
  .superRefine((payload, ctx) => {
    validateDateRange(payload, ctx);
    validateDateOfBirth(payload, ctx);
  });

const draftPracticeScopeSchema = z.object({
  field: z.string().trim().max(500),
  grade: optionalText(50),
  validFrom: dateStringSchema.optional(),
  validUntil: dateStringSchema.optional(),
});

const practiceScopeSchema = draftPracticeScopeSchema.extend({
  field: z.string().trim().min(1, "Vui lòng nhập lĩnh vực hành nghề.").max(500),
}).refine(({ validFrom, validUntil }) => !validFrom || !validUntil || validFrom <= validUntil, {
  path: ["validUntil"],
  message: "Ngày hết hạn phải từ ngày bắt đầu trở đi.",
});

const certificateSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    certificateNumber: optionalText(100),
    decisionNumber: optionalText(100),
    practiceScopes: z.array(practiceScopeSchema).max(50).optional(),
    trainingInstitution: optionalText(200),
    trainingMode: optionalText(100),
    professionalQualification: optionalText(300),
    practiceField: optionalText(500),
    practiceGrade: optionalText(50),
    issuer: optionalText(200),
    issuedAt: dateStringSchema.optional(),
    expiresAt: dateStringSchema.optional(),
    imageUrls: z.array(imageUrlSchema).min(1),
    description: optionalText(2000),
  })
  .superRefine(validateDateRange);

const draftIdentityDocumentSchema = z.object({
  ...identityFields,
  type: identityFields.type.default("cccd"),
  documentNumber: identityFields.documentNumber.optional(),
  fullName: identityFields.fullName.optional(),
});

const draftCertificateSchema = z.object({
  title: z.string().trim().max(200).optional(),
  certificateNumber: optionalText(100),
  decisionNumber: optionalText(100),
  practiceScopes: z.array(draftPracticeScopeSchema).max(50).optional(),
  trainingInstitution: optionalText(200),
  trainingMode: optionalText(100),
  professionalQualification: optionalText(300),
  practiceField: optionalText(500),
  practiceGrade: optionalText(50),
  issuer: optionalText(200),
  issuedAt: dateStringSchema.optional(),
  expiresAt: dateStringSchema.optional(),
  imageUrls: z.array(imageUrlSchema).default([]),
});

const initialProviderApplicationSchema = z.object({
  applicationType: z.literal("initial").default("initial"),
  description: z.string().trim().min(1).max(2000),
  experienceYears: z.number().int().min(0),
  serviceIds: z.array(objectIdSchema).min(1),
  identityDocument: identityDocumentSchema,
  certificates: z.array(certificateSchema).default([]),
});

const serviceAdditionApplicationSchema = z.object({
  applicationType: z.literal("service_addition"),
  description: z.string().trim().max(2000).optional().default(""),
  experienceYears: z.number().int().min(0).optional().default(0),
  serviceIds: z.array(objectIdSchema).min(1),
  certificates: z.array(certificateSchema).default([]),
});

export const createProviderApplicationSchema = z.union([
  initialProviderApplicationSchema,
  serviceAdditionApplicationSchema,
]);

export const saveProviderApplicationDraftSchema = z.object({
  onboardingStep: z.number().int().min(1).max(3).optional(),
  description: z.string().trim().max(2000).optional(),
  experienceYears: z.number().int().min(0).optional(),
  serviceIds: z.array(objectIdSchema).optional(),
  identityDocument: draftIdentityDocumentSchema.optional(),
  certificates: z.array(draftCertificateSchema).optional(),
});

export const reviewProviderApplicationSchema = z
  .object({
    status: z.enum(["approved", "rejected"]),
    rejectionReason: z.string().trim().max(200).optional(),
    rejectionNotes: z.string().trim().max(2000).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.status !== "rejected") return;
    if (!data.rejectionReason) {
      ctx.addIssue({
        code: "custom",
        path: ["rejectionReason"],
        message: "Lý do từ chối là bắt buộc",
      });
    }
    if (!data.rejectionNotes) {
      ctx.addIssue({
        code: "custom",
        path: ["rejectionNotes"],
        message: "Ghi chú chi tiết là bắt buộc",
      });
    }
  });

export const providerApplicationIdParamSchema = z.object({
  id: objectIdSchema,
});

export const providerApplicationListQuerySchema = z.object({
  status: z
    .enum(["draft", "pending", "resubmitted", "approved", "rejected"])
    .optional(),
  keyword: z.string().trim().max(100).optional(),
  categoryId: objectIdSchema.optional(),
  applicationType: z.enum(["initial", "service_addition"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
}).and(adminDashboardQuerySchema);
