import { serviceImageResponse } from "../utils/serviceImageResponse";
import mongoose, { Types } from "mongoose";
import { AppError } from "../utils/appError";
import User from "../models/user.model";
import { Provider, type IIdentityDocument, type IProviderCertificate } from "../models/provider.model";
import { ProviderApplication } from "../models/providerApplication.model";
import { Session } from "../models/session.model";
import { Service } from "../models/service.model";
import { createNotificationRecord, emitRealtimeNotification } from "./notification.service";
import { enqueueProviderApplicationEmail } from "./providerApplicationEmail.service";
import type { AutomatedReviewContext } from "../ai/admin/admin-ai.review-context";
import { identityNumberLast3, identityNumberProjection, includeIdentityNumber, protectIdentityNumber, readIdentityNumber } from "../utils/identityDocumentNumber";
import { createLogger } from "../utils/logger";

const identityAccessLogger = createLogger("ProviderApplicationIdentity");

const notifyInitialApplicationSubmitted = async (
  userId: string,
  applicationId: Types.ObjectId,
) => {
  await createNotificationRecord({
    userId,
    type: "SYSTEM",
    title: "Hồ sơ Provider đã được gửi thành công",
    content:
      "Hồ sơ của bạn đã được gửi thành công. Bạn sẽ nhận được thông tin phản hồi ngay sau khi quản trị viên kiểm duyệt xong. Sau khi được phê duyệt, bạn có thể bắt đầu nhận việc.",
    data: {
      providerApplicationId: applicationId,
      status: "pending",
    },
  });
};

type IdentityDocumentPayload = {
  type: "cccd" | "passport";
  documentNumber: string;
  fullName: string;
  issuedPlace?: string;
  issuedAt?: string;
  expiresAt?: string;
  dateOfBirth?: string;
  gender?: "male" | "female" | "other";
  nationality?: string;
  placeOfOrigin?: string;
  placeOfResidence?: string;
  frontImageUrl?: string;
  backImageUrl?: string;
  passportImageUrl?: string;
};

type CertificatePayload = {
  title: string;
  certificateNumber?: string;
  decisionNumber?: string;
  practiceScopes?: IProviderCertificate["practiceScopes"];
  trainingInstitution?: string;
  trainingMode?: string;
  professionalQualification?: string;
  practiceField?: string;
  practiceGrade?: string;
  issuer?: string;
  issuedAt?: string;
  expiresAt?: string;
  imageUrls: string[];
  description?: string;
};

interface CreateProviderApplicationPayload {
  applicationType?: "initial" | "service_addition";
  description?: string;
  experienceYears?: number;
  serviceIds: string[];
  identityDocument?: IdentityDocumentPayload;
  certificates?: CertificatePayload[];
}

interface SaveProviderApplicationDraftPayload {
  description?: string;
  experienceYears?: number;
  serviceIds?: string[];
  identityDocument?: Partial<IdentityDocumentPayload>;
  certificates?: Array<Partial<CertificatePayload>>;
  onboardingStep?: 1 | 2 | 3;
}

interface ReviewProviderApplicationPayload {
  status: "approved" | "rejected";
  rejectionReason?: string;
  rejectionNotes?: string;
}

interface ApplicationQuery {
  fromDate?: Date;
  toDate?: Date;
  status?: string;
  keyword?: string;
  categoryId?: string;
  applicationType?: "initial" | "service_addition";
  page?: string | number;
  limit?: string | number;
}

const assertObjectId = (id: string, fieldName: string) => {
  if (!Types.ObjectId.isValid(id)) {
    throw new AppError(`Định danh ${fieldName} không hợp lệ`, 400);
  }
};

const getPagination = (query: ApplicationQuery) => {
  const page = Math.max(Number(query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(query.limit) || 10, 1), 50);

  return { page, limit, skip: (page - 1) * limit };
};

const servicePopulate = {
  path: "serviceIds",
  select: "name slug categoryId serviceType fixedPrice image coverImage",
  transform: serviceImageResponse,
  populate: {
    path: "categoryId",
    select: "name slug icon iconColor",
  },
};

const assertServicesActive = async (serviceIds: string[], session?: mongoose.ClientSession) => {
  const uniqueIds = [...new Set(serviceIds)];
  const filter = {
    _id: { $in: uniqueIds },
    isActive: true,
    isDeleted: false,
  };
  // Ghi phiên bản trong transaction để phát hiện dịch vụ bị ngừng/xóa đồng thời khi duyệt.
  const count = session
    ? (await Service.updateMany(filter, { $inc: { __v: 1 } }, { session, runValidators: true, timestamps: false })).matchedCount
    : await Service.countDocuments(filter);

  if (count !== uniqueIds.length) {
    throw new AppError("Một hoặc nhiều dịch vụ không hợp lệ", 400);
  }

  return uniqueIds;
};

const assertNewProviderServices = async (
  userId: string,
  serviceIds: string[],
) => {
  const provider = await Provider.findOne({ userId, isDeleted: false }).select(
    "serviceIds",
  );
  if (!provider) {
    throw new AppError("Không tìm thấy hồ sơ provider", 404);
  }

  const currentServiceIds = new Set(provider.serviceIds.map(String));
  const duplicatedService = serviceIds.some((id) => currentServiceIds.has(id));
  if (duplicatedService) {
    throw new AppError(
      "Đơn chỉ được chứa các dịch vụ chưa có trong hồ sơ provider",
      409,
    );
  }
};

const toDate = (value?: string | Date) => {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
};

const buildPendingIdentityDocument = (
  payload: IdentityDocumentPayload,
): IIdentityDocument => ({
  type: payload.type,
  ...protectIdentityNumber(payload.documentNumber),
  fullName: payload.fullName,
  issuedPlace: payload.issuedPlace,
  issuedAt: toDate(payload.issuedAt),
  expiresAt: toDate(payload.expiresAt),
  dateOfBirth: toDate(payload.dateOfBirth),
  gender: payload.gender,
  nationality: payload.nationality,
  placeOfOrigin: payload.placeOfOrigin,
  placeOfResidence: payload.placeOfResidence,
  frontImageUrl: payload.type === "cccd" ? payload.frontImageUrl : undefined,
  backImageUrl: payload.type === "cccd" ? payload.backImageUrl : undefined,
  passportImageUrl:
    payload.type === "passport" ? payload.passportImageUrl : undefined,
  verificationStatus: "pending",
  provider: "manual",
  consentAcceptedAt: new Date(),
  submittedAt: new Date(),
  reviewedBy: null,
  reviewedAt: null,
  rejectionReason: null,
});

const buildPendingCertificates = (
  certificates: CertificatePayload[] = [],
): IProviderCertificate[] =>
  certificates.map((certificate) => ({
    title: certificate.title,
    certificateNumber: certificate.certificateNumber,
    decisionNumber: certificate.decisionNumber,
    practiceScopes: certificate.practiceScopes,
    trainingInstitution: certificate.trainingInstitution,
    trainingMode: certificate.trainingMode,
    professionalQualification: certificate.professionalQualification,
    practiceField: certificate.practiceField,
    practiceGrade: certificate.practiceGrade,
    issuer: certificate.issuer,
    issuedAt: toDate(certificate.issuedAt),
    expiresAt: toDate(certificate.expiresAt),
    imageUrls: certificate.imageUrls,
    description: certificate.description,
    status: "pending",
    reviewedBy: null,
    reviewedAt: null,
    rejectionReason: null,
  }));

const buildDraftIdentityDocument = (
  payload?: Partial<IdentityDocumentPayload>,
): Partial<IIdentityDocument> | undefined => {
  if (!payload) return undefined;

  return {
    type: payload.type || "cccd",
    ...protectIdentityNumber(payload.documentNumber),
    fullName: payload.fullName,
    issuedPlace: payload.issuedPlace,
    issuedAt: toDate(payload.issuedAt),
    expiresAt: toDate(payload.expiresAt),
    dateOfBirth: toDate(payload.dateOfBirth),
    gender: payload.gender,
    nationality: payload.nationality,
    placeOfOrigin: payload.placeOfOrigin,
    placeOfResidence: payload.placeOfResidence,
    frontImageUrl: payload.frontImageUrl,
    backImageUrl: payload.backImageUrl,
    passportImageUrl: payload.passportImageUrl,
    verificationStatus: "unsubmitted",
    provider: "manual",
    reviewedBy: null,
    reviewedAt: null,
    rejectionReason: null,
  };
};

const buildDraftCertificates = (
  certificates: Array<Partial<CertificatePayload>> = [],
): Partial<IProviderCertificate>[] =>
  certificates
    .filter((certificate) =>
      Boolean(
        certificate.title ||
          certificate.certificateNumber ||
          certificate.decisionNumber ||
          certificate.practiceScopes?.length ||
          certificate.issuer ||
          certificate.trainingInstitution ||
          certificate.trainingMode ||
          certificate.professionalQualification ||
          certificate.practiceField ||
          certificate.practiceGrade ||
          certificate.issuedAt ||
          certificate.expiresAt ||
          certificate.imageUrls?.length,
      ),
    )
    .map((certificate) => ({
      title: certificate.title || "",
      certificateNumber: certificate.certificateNumber,
      decisionNumber: certificate.decisionNumber,
      practiceScopes: certificate.practiceScopes,
      trainingInstitution: certificate.trainingInstitution,
      trainingMode: certificate.trainingMode,
      professionalQualification: certificate.professionalQualification,
      practiceField: certificate.practiceField,
      practiceGrade: certificate.practiceGrade,
      issuer: certificate.issuer,
      issuedAt: toDate(certificate.issuedAt),
      expiresAt: toDate(certificate.expiresAt),
      imageUrls: certificate.imageUrls || [],
      description: certificate.description,
      status: "pending",
      reviewedBy: null,
      reviewedAt: null,
      rejectionReason: null,
    }));

const approveIdentityDocument = (
  identity: IIdentityDocument | undefined,
  adminId: string | null,
): IIdentityDocument | undefined => {
  if (!identity) return undefined;

  return {
    type: identity.type,
    ...(identity.encryptedDocumentNumber
      ? { encryptedDocumentNumber: identity.encryptedDocumentNumber, numberLast3: identityNumberLast3(identity) }
      : { numberLast3: identityNumberLast3(identity), ...protectIdentityNumber(identity.documentNumber) }),
    fullName: identity.fullName,
    issuedPlace: identity.issuedPlace,
    issuedAt: identity.issuedAt,
    expiresAt: identity.expiresAt,
    dateOfBirth: identity.dateOfBirth,
    gender: identity.gender,
    nationality: identity.nationality,
    placeOfOrigin: identity.placeOfOrigin,
    placeOfResidence: identity.placeOfResidence,
    frontImageUrl: identity.frontImageUrl,
    backImageUrl: identity.backImageUrl,
    passportImageUrl: identity.passportImageUrl,
    selfieImageUrl: identity.selfieImageUrl,
    verificationStatus: "verified",
    provider: "manual",
    providerReferenceId: identity.providerReferenceId,
    consentAcceptedAt: identity.consentAcceptedAt,
    submittedAt: identity.submittedAt,
    verifiedAt: new Date(),
    reviewedBy: adminId ? new Types.ObjectId(adminId) : null,
    reviewedAt: new Date(),
    rejectionReason: null,
  };
};

const approveCertificates = (
  certificates: IProviderCertificate[] = [],
  adminId: string | null,
): IProviderCertificate[] =>
  certificates.map((certificate) => ({
    title: certificate.title,
    certificateNumber: certificate.certificateNumber,
    decisionNumber: certificate.decisionNumber,
    practiceScopes: certificate.practiceScopes,
    trainingInstitution: certificate.trainingInstitution,
    trainingMode: certificate.trainingMode,
    professionalQualification: certificate.professionalQualification,
    practiceField: certificate.practiceField,
    practiceGrade: certificate.practiceGrade,
    issuer: certificate.issuer,
    issuedAt: certificate.issuedAt,
    expiresAt: certificate.expiresAt,
    imageUrls: certificate.imageUrls || [],
    description: certificate.description,
    isPublic: false,
    status: "approved",
    reviewedBy: adminId ? new Types.ObjectId(adminId) : null,
    reviewedAt: new Date(),
    rejectionReason: null,
  }));

export const createApplication = async (
  userId: string,
  payload: CreateProviderApplicationPayload,
) => {
  assertObjectId(userId, "người dùng");
  const applicationType = payload.applicationType || "initial";
  const serviceIds = await assertServicesActive(payload.serviceIds);

  const user = await User.findOne({ _id: userId, isDeleted: false });

  if (!user) {
    throw new AppError("Không tìm thấy người dùng", 404);
  }

  if (user.status !== "active") {
    throw new AppError("Tài khoản không ở trạng thái hoạt động", 403);
  }

  const canSubmitInitial =
    user.role === "CUSTOMER" ||
    (user.role === "PROVIDER" &&
      user.providerOnboardingStatus === "PROFILE_INCOMPLETE");
  const canSubmitServiceAddition =
    user.role === "PROVIDER" &&
    (!user.providerOnboardingStatus ||
      user.providerOnboardingStatus === "APPROVED");
  if (
    (applicationType === "initial" && !canSubmitInitial) ||
    (applicationType === "service_addition" && !canSubmitServiceAddition)
  ) {
    throw new AppError(
      applicationType === "initial"
        ? "Chỉ khách hàng mới có thể đăng ký trở thành provider"
        : "Chỉ provider mới có thể đăng ký thêm dịch vụ",
      403,
    );
  }

  if (applicationType === "service_addition") {
    await assertNewProviderServices(userId, serviceIds);
  }

  const pendingApplication = await ProviderApplication.findOne({
    userId,
    status: { $in: ["pending", "resubmitted"] },
    isDeleted: false,
  });

  if (pendingApplication) {
    throw new AppError("Bạn đã có hồ sơ đang chờ xét duyệt", 400);
  }

  const draftApplication = applicationType === "initial"
    ? await ProviderApplication.findOne({
    userId,
    applicationType: { $in: ["initial", null] },
    status: "draft",
    isDeleted: false,
      })
    : null;

  if (draftApplication) {
    const submittedAt = new Date();
    if (!payload.identityDocument) {
      throw new AppError("Hồ sơ đăng ký provider chưa đầy đủ", 400);
    }
    draftApplication.$where = { status: "draft", isDeleted: false };
    draftApplication.applicationType = "initial";
    draftApplication.description = payload.description || "";
    draftApplication.experienceYears = payload.experienceYears || 0;
    draftApplication.serviceIds = serviceIds.map((id) => new Types.ObjectId(id));
    draftApplication.identityDocument = buildPendingIdentityDocument(payload.identityDocument);
    draftApplication.certificates = buildPendingCertificates(payload.certificates);
    draftApplication.status = "pending";
    draftApplication.submittedAt = submittedAt;
    draftApplication.rejectionReason = null;
    draftApplication.rejectionNotes = null;
    draftApplication.reviewedBy = null;
    draftApplication.reviewedAt = null;
    draftApplication.reviewHistory.push({
      action: "submitted",
      status: "pending",
      actorId: new Types.ObjectId(userId),
      actorRole: user.role,
      occurredAt: submittedAt,
    });
    const savedApplication = await draftApplication.save().catch((error: unknown) => {
      if (error instanceof Error && error.name === "DocumentNotFoundError") {
        throw new AppError("Bản nháp đã thay đổi. Vui lòng tải lại hồ sơ.", 409);
      }
      throw error;
    });
    if (user.providerOnboardingStatus || user.role === "PROVIDER") {
      user.providerOnboardingStatus = "PENDING_REVIEW";
      user.providerOnboardingStep = 3;
      await user.save();
    }
    await notifyInitialApplicationSubmitted(
      userId,
      savedApplication._id as Types.ObjectId,
    );
    return savedApplication;
  }

  const submittedAt = new Date();
  const application = await ProviderApplication.create({
    userId,
    applicationType,
    description: payload.description || "",
    experienceYears: payload.experienceYears || 0,
    serviceIds,
    identityDocument: payload.identityDocument
      ? buildPendingIdentityDocument(payload.identityDocument)
      : undefined,
    certificates: buildPendingCertificates(payload.certificates),
    status: "pending",
    submittedAt,
    reviewHistory: [
      {
        action: "submitted",
        status: "pending",
        actorId: new Types.ObjectId(userId),
        actorRole: user.role,
        occurredAt: submittedAt,
      },
    ],
  });
  if (applicationType === "initial" && (user.providerOnboardingStatus || user.role === "PROVIDER")) {
    user.providerOnboardingStatus = "PENDING_REVIEW";
    user.providerOnboardingStep = 3;
    await user.save();
  }
  if (applicationType === "initial") {
    await notifyInitialApplicationSubmitted(
      userId,
      application._id as Types.ObjectId,
    );
  }
  return application;
};

export const saveDraftApplication = async (
  userId: string,
  payload: SaveProviderApplicationDraftPayload,
) => {
  assertObjectId(userId, "người dùng");

  const user = await User.findOne({ _id: userId, isDeleted: false });

  if (!user) {
    throw new AppError("Không tìm thấy người dùng", 404);
  }

  if (user.status !== "active") {
    throw new AppError("Tài khoản không ở trạng thái hoạt động", 403);
  }

  const canSaveInitialDraft =
    user.role === "CUSTOMER" ||
    (user.role === "PROVIDER" &&
      user.providerOnboardingStatus === "PROFILE_INCOMPLETE");
  if (!canSaveInitialDraft) {
    throw new AppError("Bạn không có quyền lưu nháp hồ sơ Provider", 403);
  }

  const pendingApplication = await ProviderApplication.findOne({
    userId,
    status: { $in: ["pending", "resubmitted"] },
    isDeleted: false,
  });

  if (pendingApplication) {
    throw new AppError("Bạn đã có hồ sơ đang chờ xét duyệt", 400);
  }

  const rejectedApplication = await ProviderApplication.exists({
    userId,
    status: "rejected",
    isDeleted: false,
  });
  if (rejectedApplication) {
    throw new AppError(
      "Hồ sơ bị từ chối phải được sửa bằng chức năng gửi lại",
      409,
    );
  }

  const serviceIds = payload.serviceIds?.length
    ? await assertServicesActive(payload.serviceIds)
    : [];

  const application = await ProviderApplication.findOneAndUpdate(
    {
      userId,
      applicationType: { $in: ["initial", null] },
      status: "draft",
      isDeleted: false,
    },
    {
      userId,
      applicationType: "initial",
      description: payload.description || "",
      experienceYears: payload.experienceYears ?? 0,
      serviceIds: serviceIds.map((id) => new Types.ObjectId(id)),
      identityDocument: buildDraftIdentityDocument(payload.identityDocument),
      certificates: buildDraftCertificates(payload.certificates),
      status: "draft",
      rejectionReason: null,
      rejectionNotes: null,
      reviewedBy: null,
      reviewedAt: null,
      isDeleted: false,
      deletedAt: null,
    },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true, runValidators: true },
  );

  if (user.providerOnboardingStatus || user.role === "PROVIDER") {
    user.providerOnboardingStep = payload.onboardingStep || user.providerOnboardingStep || 1;
    await user.save();
  }

  return getMyApplication(String(application.userId));
};

export const deleteDraftApplication = async (userId: string) => {
  assertObjectId(userId, "người dùng");

  await ProviderApplication.updateMany(
    {
      userId,
      applicationType: { $in: ["initial", null] },
      status: "draft",
      isDeleted: false,
    },
    { $set: { isDeleted: true, deletedAt: new Date() } },
    { runValidators: true },
  );
};

export const getMyApplication = async (userId: string) => {
  assertObjectId(userId, "người dùng");

  const activeApplication = await ProviderApplication.findOne({
    userId,
    status: { $in: ["draft", "pending", "resubmitted"] },
    isDeleted: false,
  })
    .sort({ updatedAt: -1 })
    .populate(servicePopulate)
    .populate("reviewedBy", "fullName email")
    .populate("reviewHistory.actorId", "fullName email role");

  if (activeApplication) return activeApplication;

  return ProviderApplication.findOne({ userId, isDeleted: false })
    .sort({ updatedAt: -1 })
    .populate(servicePopulate)
    .populate("reviewedBy", "fullName email")
    .populate("reviewHistory.actorId", "fullName email role");
};

export const getMyApplications = async (
  userId: string,
  query: ApplicationQuery = {},
) => {
  assertObjectId(userId, "người dùng");
  const { page, limit, skip } = getPagination(query);
  const filter = { userId, isDeleted: false };
  const [items, total] = await Promise.all([
    ProviderApplication.find(filter)
      .sort({ updatedAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate(servicePopulate)
      .populate("reviewedBy", "fullName email")
      .populate("reviewHistory.actorId", "fullName email role"),
    ProviderApplication.countDocuments(filter),
  ]);

  return {
    items,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
};

export const getMyApplicationById = async (
  userId: string,
  applicationId: string,
) => {
  assertObjectId(userId, "người dùng");
  assertObjectId(applicationId, "hồ sơ đăng ký");

  const application = await ProviderApplication.findOne({
    _id: applicationId,
    userId,
    isDeleted: false,
  })
    .populate(servicePopulate)
    .populate("reviewedBy", "fullName email")
    .populate("reviewHistory.actorId", "fullName email role");

  if (!application) {
    throw new AppError("Không tìm thấy hồ sơ Provider", 404);
  }
  return application;
};

export const getApplicationIdentityNumber = async (
  applicationId: string,
  actor: { id: string; role: string },
) => {
  assertObjectId(applicationId, "hồ sơ đăng ký");
  const application = await ProviderApplication.findOne({
    _id: applicationId,
    isDeleted: false,
    ...(actor.role === "ADMIN" ? {} : { userId: actor.id }),
  }).select(identityNumberProjection);

  if (!application) throw new AppError("Không tìm thấy hồ sơ đăng ký nhà cung cấp", 404);
  const documentNumber = readIdentityNumber(application.identityDocument);
  if (documentNumber) {
    identityAccessLogger.info("Đã truy cập số giấy tờ trong hồ sơ thợ.", {
      actorId: actor.id, applicationId,
    });
  }
  return { documentNumber };
};

export const getApplicationCertificateNumber = async (
  applicationId: string,
  certificateId: string,
  actor: { id: string; role: string },
) => {
  assertObjectId(applicationId, "hồ sơ đăng ký");
  assertObjectId(certificateId, "chứng chỉ");
  const certificateObjectId = new Types.ObjectId(certificateId);
  const application = await ProviderApplication.findOne({
    _id: applicationId,
    isDeleted: false,
    ...(actor.role === "ADMIN" ? {} : { userId: actor.id }),
  }).select("certificates._id certificates.certificateNumber");
  const certificate = application?.certificates.find((item) => item._id?.equals(certificateObjectId));
  if (!certificate) throw new AppError("Không tìm thấy chứng chỉ trong hồ sơ.", 404);
  if (certificate.certificateNumber) {
    identityAccessLogger.info("Đã truy cập số chứng chỉ trong hồ sơ thợ.", {
      actorId: actor.id, applicationId, certificateId,
    });
  }
  return { certificateNumber: certificate.certificateNumber || null };
};

export const getMyApplicationEditNumbers = async (applicationId: string, userId: string) => {
  assertObjectId(applicationId, "hồ sơ đăng ký");
  const application = await ProviderApplication.findOne({
    _id: applicationId,
    userId,
    status: { $in: ["draft", "rejected"] },
    isDeleted: false,
  }).select(`${identityNumberProjection} certificates._id certificates.certificateNumber`);
  if (!application) throw new AppError("Không tìm thấy hồ sơ có thể chỉnh sửa.", 404);
  return {
    documentNumber: readIdentityNumber(application.identityDocument),
    certificates: application.certificates.map(({ _id, certificateNumber }) => ({
      id: String(_id), certificateNumber,
    })),
  };
};

export const resubmitApplication = async (
  userId: string,
  applicationId: string,
  payload: CreateProviderApplicationPayload,
) => {
  assertObjectId(userId, "người dùng");
  assertObjectId(applicationId, "hồ sơ đăng ký");
  const serviceIds = await assertServicesActive(payload.serviceIds);

  const activeApplication = await ProviderApplication.exists({
    userId,
    _id: { $ne: applicationId },
    status: { $in: ["pending", "resubmitted"] },
    isDeleted: false,
  });
  if (activeApplication) {
    throw new AppError("Bạn đã có hồ sơ khác đang chờ xét duyệt", 409);
  }

  const resubmittedAt = new Date();
  const application = await ProviderApplication.findOne({
    _id: applicationId,
    userId,
    status: "rejected",
    isDeleted: false,
  });
  if (!application) {
    throw new AppError("Chỉ hồ sơ bị từ chối mới có thể gửi lại", 400);
  }

  const applicationType = application.applicationType || "initial";
  const user = await User.findOne({ _id: userId, isDeleted: false }).select(
    "role status providerOnboardingStatus",
  );
  const canResubmitInitial =
    user?.role === "CUSTOMER" ||
    (user?.role === "PROVIDER" && user.providerOnboardingStatus === "REJECTED");
  const canResubmitServiceAddition =
    user?.role === "PROVIDER" &&
    (!user.providerOnboardingStatus || user.providerOnboardingStatus === "APPROVED");
  if (
    !user ||
    user.status !== "active" ||
    (applicationType === "initial" && !canResubmitInitial) ||
    (applicationType === "service_addition" && !canResubmitServiceAddition)
  ) {
    throw new AppError("Bạn không có quyền gửi lại hồ sơ này", 403);
  }
  if ((payload.applicationType || "initial") !== applicationType) {
    throw new AppError("Không thể thay đổi loại hồ sơ khi gửi lại", 400);
  }
  if (applicationType === "service_addition") {
    await assertNewProviderServices(userId, serviceIds);
  }
  if (applicationType === "initial" && (!payload.identityDocument)) {
    throw new AppError("Hồ sơ đăng ký provider chưa đầy đủ", 400);
  }

  application.description = payload.description || "";
  application.experienceYears = payload.experienceYears || 0;
  application.serviceIds = serviceIds.map((id) => new Types.ObjectId(id));
  application.identityDocument = payload.identityDocument
    ? buildPendingIdentityDocument(payload.identityDocument)
    : undefined;
  application.certificates = buildPendingCertificates(payload.certificates);
  application.status = "resubmitted";
  application.resubmittedAt = resubmittedAt;
  application.reviewHistory.push({
    action: "resubmitted",
    status: "resubmitted",
    actorId: new Types.ObjectId(userId),
    actorRole: user.role,
    occurredAt: resubmittedAt,
  });

  await application.save();
  if (applicationType === "initial" && (user.providerOnboardingStatus || user.role === "PROVIDER")) {
    user.providerOnboardingStatus = "PENDING_REVIEW";
    user.providerOnboardingStep = 3;
    await user.save();
  }
  if (applicationType === "initial") {
    await notifyInitialApplicationSubmitted(
      userId,
      application._id as Types.ObjectId,
    );
  }
  return getMyApplicationById(userId, applicationId);
};

export const getApplications = async (query: ApplicationQuery = {}) => {
  const { page, limit, skip } = getPagination(query);
  const filter: Record<string, unknown> = { isDeleted: false };

  if (query.fromDate || query.toDate) {
    filter.createdAt = {
      ...(query.fromDate ? { $gte: query.fromDate } : {}),
      ...(query.toDate ? { $lte: query.toDate } : {}),
    };
  }

  if (
    query.status &&
    ["draft", "pending", "resubmitted", "approved", "rejected"].includes(
      query.status,
    )
  ) {
    filter.status = query.status;
  } else {
    filter.status = { $ne: "draft" };
  }

  if (query.keyword) {
    const keyword = String(query.keyword)
      .trim()
      .replace(/[.*+?^$()|[\]\\{}]/g, "\\$&");
    const keywordRegex = new RegExp(keyword, "i");
    const users = await User.find({
      isDeleted: false,
      $or: [{ email: keywordRegex }, { fullName: keywordRegex }],
    }).select("_id");

    filter.userId = { $in: users.map((user) => user._id) };
  }

  if (query.categoryId) {
    assertObjectId(String(query.categoryId), "danh mục");
    const services = await Service.find({
      categoryId: new Types.ObjectId(String(query.categoryId)),
      isActive: true,
      isDeleted: false,
    }).select("_id");
    filter.serviceIds = { $in: services.map((service) => service._id) };
  }

  if (query.applicationType) {
    filter.applicationType = query.applicationType === "initial"
      ? { $in: ["initial", null] }
      : query.applicationType;
  }

  const [rankedItems, total] = await Promise.all([
    ProviderApplication.aggregate<{ _id: Types.ObjectId }>([
      { $match: filter },
      { $project: { _id: 1, createdAt: 1, status: 1 } },
      { $addFields: { reviewPriority: { $cond: [{ $in: ["$status", ["pending", "resubmitted"]] }, 0, 1] } } },
      { $sort: { reviewPriority: 1, createdAt: -1, _id: -1 } },
      { $skip: skip },
      { $limit: limit },
      { $project: { _id: 1 } },
    ]),
    ProviderApplication.countDocuments(filter),
  ]);

  const applications = rankedItems.length
    ? await ProviderApplication.find({ ...filter, _id: { $in: rankedItems.map((item) => item._id) } })
      .populate("userId", "fullName email phone avatar role status")
      .populate(servicePopulate)
      .populate("reviewedBy", "fullName email")
      .populate("reviewHistory.actorId", "fullName email role")
    : [];
  const applicationsById = new Map(applications.map((item) => [String(item._id), item]));
  const items = rankedItems.flatMap((item) => {
    const application = applicationsById.get(String(item._id));
    return application ? [application] : [];
  });

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const getApplicationById = async (applicationId: string) => {
  assertObjectId(applicationId, "hồ sơ đăng ký");

  const application = await ProviderApplication.findOne({
    _id: applicationId,
    isDeleted: false,
  })
    .populate("userId", "fullName email phone avatar role status")
    .populate(servicePopulate)
    .populate("reviewedBy", "fullName email")
    .populate("reviewHistory.actorId", "fullName email role");

  if (!application) {
    throw new AppError("Không tìm thấy hồ sơ đăng ký nhà cung cấp", 404);
  }

  return application;
};

export const reviewApplication = async (
  adminId: string,
  applicationId: string,
  payload: ReviewProviderApplicationPayload,
  automation?: AutomatedReviewContext,
) => {
  assertObjectId(adminId, "quản trị viên");
  assertObjectId(applicationId, "hồ sơ đăng ký");

  const session = await mongoose.startSession();
  let reviewNotification: Awaited<ReturnType<typeof createNotificationRecord>> | undefined;

  try {
    await session.withTransaction(async () => {
      const application = await ProviderApplication.findOne({
        _id: applicationId,
        isDeleted: false,
      }).select(includeIdentityNumber).session(session);

      if (!application) {
        throw new AppError("Không tìm thấy hồ sơ đăng ký nhà cung cấp", 404);
      }

      if (automation) await automation.beforeWrite(session);
      if (!["pending", "resubmitted"].includes(application.status)) {
        throw new AppError("Chỉ hồ sơ đang chờ duyệt mới có thể xét duyệt", 400);
      }
      if (payload.status === "approved") {
        await assertServicesActive(application.serviceIds.map(String), session);
      }

      const reviewedAt = new Date();
      application.status = payload.status;
      application.reviewedBy = automation ? null : new Types.ObjectId(adminId);
      application.reviewSource = automation ? "ai" : "manual";
      application.aiAssessmentId = automation ? new Types.ObjectId(automation.assessmentId) : null;
      application.reviewedAt = reviewedAt;

      const isServiceAddition = application.applicationType === "service_addition";
      const approved = payload.status === "approved";
      const actionUrl = approved ? "/provider/profile#application-history"
        : isServiceAddition ? "/provider/profile" : `/register-provider?applicationId=${applicationId}`;
      reviewNotification = await createNotificationRecord({
        userId: application.userId,
        type: "SYSTEM",
        title: approved ? "Hồ sơ Provider đã được phê duyệt" : "Hồ sơ Provider cần chỉnh sửa",
        content: approved
          ? isServiceAddition
            ? "Đơn bổ sung dịch vụ đã được phê duyệt. Dịch vụ và chứng chỉ mới đã được thêm vào hồ sơ của bạn."
            : "Hồ sơ của bạn đã được phê duyệt."
          : `Hồ sơ bị từ chối: ${payload.rejectionReason}. ${payload.rejectionNotes} Vui lòng chỉnh sửa và gửi lại.`,
        data: {
          providerApplicationId: application._id,
          applicationType: application.applicationType || "initial",
          status: payload.status,
          actionUrl,
        },
      }, { session, deferRealtime: true });
      await enqueueProviderApplicationEmail(application, payload, actionUrl, session);

      if (payload.status === "rejected") {
        application.rejectionReason = payload.rejectionReason || null;
        application.rejectionNotes = payload.rejectionNotes || null;
        application.reviewHistory.push({
          action: "rejected",
          status: "rejected",
          actorId: automation ? null : new Types.ObjectId(adminId),
          actorType: automation ? "system" : "user",
          actorRole: "ADMIN",
          occurredAt: reviewedAt,
          rejectionReason: payload.rejectionReason || null,
          notes: payload.rejectionNotes || null,
        });
        await application.save({ session });
        if (!isServiceAddition) {
          await User.updateOne(
            { _id: application.userId, role: { $in: ["CUSTOMER", "PROVIDER"] }, isDeleted: false },
            {
              $set: {
                providerOnboardingStatus: "REJECTED",
                providerOnboardingStep: 3,
              },
            },
            { runValidators: true, session },
          );
        }
        return;
      }

      application.rejectionReason = null;
      application.rejectionNotes = null;
      application.reviewHistory.push({
        action: "approved",
        status: "approved",
        actorId: automation ? null : new Types.ObjectId(adminId),
        actorType: automation ? "system" : "user",
        actorRole: "ADMIN",
        occurredAt: reviewedAt,
      });

      const identityDocument = approveIdentityDocument(
        application.identityDocument,
        automation ? null : adminId,
      );
      const certificates = approveCertificates(application.certificates, automation ? null : adminId);

      await application.save({ session });

      if (application.applicationType === "service_addition") {
        const provider = await Provider.findOne({
          userId: application.userId,
          isDeleted: false,
        }).session(session);
        if (!provider) {
          throw new AppError("Không tìm thấy hồ sơ provider", 404);
        }

        const currentServiceIds = new Set(provider.serviceIds.map(String));
        const newServiceIds = application.serviceIds.filter(
          (serviceId) => !currentServiceIds.has(String(serviceId)),
        );
        if (!newServiceIds.length) {
          throw new AppError("Các dịch vụ trong đơn đã có trong hồ sơ provider", 409);
        }

        provider.serviceIds.push(...newServiceIds);
        provider.certificates.push(...certificates);
        await provider.save({ session, validateBeforeSave: true });
        return;
      }

      await Provider.findOneAndUpdate(
        { userId: application.userId },
        {
          $set: {
            userId: application.userId,
            description: application.description,
            experienceYears: application.experienceYears,
            serviceIds: application.serviceIds,
            identityDocument,
            certificates,
            availabilityStatus: "offline",
            verified: true,
            isDeleted: false,
            deletedAt: null,
          },
        },
        {
          upsert: true,
          returnDocument: "after",
          runValidators: true,
          setDefaultsOnInsert: true,
          session,
        },
      );

      const updatedUser = await User.findOneAndUpdate(
        { _id: application.userId, isDeleted: false },
        {
          $set: {
            role: "PROVIDER",
            providerOnboardingStatus: "APPROVED",
            providerOnboardingStep: null,
          },
        },
        { returnDocument: "after", runValidators: true, session },
      );
      if (!updatedUser) {
        throw new AppError("Không tìm thấy người dùng của hồ sơ provider", 404);
      }

      await Session.updateMany(
        { userId: application.userId, revokedAt: null },
        { $set: { revokedAt: reviewedAt } },
        { session },
      );
    });
  } finally {
    await session.endSession();
  }

  if (reviewNotification) emitRealtimeNotification(reviewNotification);
  return getApplicationById(applicationId);
};
