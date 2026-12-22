import { providerApplicationApi } from '../api/providerApplication.api';
import type {
  ProviderApplicationCertificate,
  ProviderApplicationIdentityDocument,
  ProviderApplicationPayload,
  ProviderApplicationDraftPayload,
} from '../types/providerApplication.types';
import { hasProviderApplicationDateErrors } from '../utils/providerApplicationValidation';
import { getCertificatePracticeScopes } from '../components/providerDescriptionStepHelpers';

const optional = (value?: string) => {
  const trimmed = value?.trim();
  return trimmed || undefined;
};

const cleanIdentity = (
  identity: ProviderApplicationIdentityDocument,
): ProviderApplicationIdentityDocument => {
  const clean: ProviderApplicationIdentityDocument = {
    type: identity.type,
    documentNumber: identity.documentNumber.trim(),
    fullName: identity.fullName.trim(),
    issuedPlace: optional(identity.issuedPlace),
    issuedAt: optional(identity.issuedAt),
    expiresAt: optional(identity.expiresAt),
    dateOfBirth: optional(identity.dateOfBirth),
    gender: identity.gender,
    nationality: optional(identity.nationality),
    placeOfOrigin: optional(identity.placeOfOrigin),
    placeOfResidence: identity.type === 'cccd' ? optional(identity.placeOfResidence) : undefined,
    frontImageUrl:
      identity.type === 'cccd' ? optional(identity.frontImageUrl) : undefined,
    backImageUrl:
      identity.type === 'cccd' ? optional(identity.backImageUrl) : undefined,
    passportImageUrl:
      identity.type === 'passport'
        ? optional(identity.passportImageUrl)
        : undefined,
  };

  if (!clean.documentNumber || !clean.fullName) {
    throw new Error('Vui lòng nhập đầy đủ thông tin giấy tờ định danh.');
  }

  return clean;
};

const cleanPracticeScopes = (scopes: ProviderApplicationCertificate["practiceScopes"]) =>
  scopes?.map(({ field, grade, validFrom, validUntil }) => ({
    field: field.trim(),
    grade: optional(grade),
    validFrom: optional(validFrom),
    validUntil: optional(validUntil),
  })).filter(({ field, grade, validFrom, validUntil }) => field || grade || validFrom || validUntil);

const hasCertificateDraftData = (certificate: ProviderApplicationCertificate) =>
  Boolean(
    certificate.title.trim() ||
      optional(certificate.certificateNumber) ||
      optional(certificate.decisionNumber) ||
      cleanPracticeScopes(certificate.practiceScopes)?.length ||
      optional(certificate.issuer) ||
      optional(certificate.trainingInstitution) ||
      optional(certificate.trainingMode) ||
      optional(certificate.professionalQualification) ||
      optional(certificate.practiceField) ||
      optional(certificate.practiceGrade) ||
      optional(certificate.issuedAt) ||
      optional(certificate.expiresAt) ||
      certificate.imageUrls.length,
  );

const cleanCertificates = (
  certificates: ProviderApplicationCertificate[],
): ProviderApplicationCertificate[] =>
  certificates.filter(hasCertificateDraftData).map((certificate) => {
    const clean: ProviderApplicationCertificate = {
      title: certificate.title.trim(),
      certificateNumber: optional(certificate.certificateNumber),
      practiceScopes: cleanPracticeScopes(certificate.practiceScopes ??
        getCertificatePracticeScopes(certificate).filter((scope) => scope.field.trim())),
      trainingInstitution: optional(certificate.trainingInstitution),
      trainingMode: optional(certificate.trainingMode),
      professionalQualification: optional(certificate.professionalQualification),
      practiceField: optional(certificate.practiceField),
      practiceGrade: optional(certificate.practiceGrade),
      issuer: optional(certificate.issuer),
      imageUrls: certificate.imageUrls,
    };

    if (!clean.title) {
      throw new Error(
        'Vui lòng nhập tên chứng chỉ hoặc xóa chứng chỉ đang để trống.',
      );
    }

    if (!clean.imageUrls.length) {
      throw new Error(
        'Vui lòng tải tệp chứng chỉ hoặc xóa chứng chỉ đang để trống.',
      );
    }

    return clean;
  });

const cleanDraft = (payload: ProviderApplicationDraftPayload): ProviderApplicationDraftPayload => ({
  applicationType: payload.applicationType,
  experienceYears: payload.experienceYears,
  onboardingStep: payload.onboardingStep,
  serviceIds: [...new Set(payload.serviceIds)],
  description: payload.description.trim(),
  identityDocument: {
    type: payload.identityDocument.type,
    documentNumber: payload.identityDocument.documentNumber.trim(),
    fullName: payload.identityDocument.fullName.trim(),
    issuedPlace: optional(payload.identityDocument.issuedPlace),
    issuedAt: optional(payload.identityDocument.issuedAt),
    expiresAt: optional(payload.identityDocument.expiresAt),
    dateOfBirth: optional(payload.identityDocument.dateOfBirth),
    gender: payload.identityDocument.gender,
    nationality: optional(payload.identityDocument.nationality),
    placeOfOrigin: optional(payload.identityDocument.placeOfOrigin),
    placeOfResidence: payload.identityDocument.type === 'cccd'
      ? optional(payload.identityDocument.placeOfResidence) : undefined,
    frontImageUrl: optional(payload.identityDocument.frontImageUrl),
    backImageUrl: optional(payload.identityDocument.backImageUrl),
    passportImageUrl: optional(payload.identityDocument.passportImageUrl),
  },
  certificates: payload.certificates
    .filter(hasCertificateDraftData)
    .map((certificate) => ({
      ...certificate,
      title: certificate.title.trim(),
      certificateNumber: optional(certificate.certificateNumber),
      decisionNumber: optional(certificate.decisionNumber),
      practiceScopes: cleanPracticeScopes(certificate.practiceScopes),
      trainingInstitution: optional(certificate.trainingInstitution),
      trainingMode: optional(certificate.trainingMode),
      professionalQualification: optional(certificate.professionalQualification),
      practiceField: optional(certificate.practiceField),
      practiceGrade: optional(certificate.practiceGrade),
      issuer: optional(certificate.issuer),
      issuedAt: optional(certificate.issuedAt),
      expiresAt: optional(certificate.expiresAt),
      imageUrls: certificate.imageUrls.filter(Boolean),
    })),
});

export const providerApplicationService = {
  loadCategories: providerApplicationApi.categories,
  loadMine: providerApplicationApi.mine,
  loadDetail: providerApplicationApi.detail,
  uploadImage: providerApplicationApi.uploadImage,
  deleteDraft: providerApplicationApi.deleteDraft,
  saveDraft: (payload: ProviderApplicationDraftPayload) =>
    providerApplicationApi.saveDraft(cleanDraft(payload)),
  submit: (payload: ProviderApplicationPayload) => {
    if (hasProviderApplicationDateErrors(payload)) {
      throw new Error('Vui lòng kiểm tra lại ngày cấp và ngày hết hạn của tài liệu.');
    }

    const clean = {
      applicationType: payload.applicationType,
      experienceYears: payload.experienceYears,
      serviceIds: [...new Set(payload.serviceIds)],
      description: payload.description.trim(),
      identityDocument: cleanIdentity(payload.identityDocument),
      certificates: cleanCertificates(payload.certificates),
    };

    if (!clean.serviceIds.length || !clean.description) {
      throw new Error('Vui lòng hoàn thành tất cả thông tin bắt buộc.');
    }

    return providerApplicationApi.create(clean);
  },
  resubmit: (id: string, payload: ProviderApplicationPayload) => {
    if (hasProviderApplicationDateErrors(payload)) {
      throw new Error('Vui lòng kiểm tra lại ngày cấp và ngày hết hạn của tài liệu.');
    }
    const clean = {
      applicationType: payload.applicationType,
      experienceYears: payload.experienceYears,
      serviceIds: [...new Set(payload.serviceIds)],
      description: payload.description.trim(),
      identityDocument: cleanIdentity(payload.identityDocument),
      certificates: cleanCertificates(payload.certificates),
    };
    if (!clean.serviceIds.length || !clean.description) {
      throw new Error('Vui lòng hoàn thành tất cả thông tin bắt buộc.');
    }
    return providerApplicationApi.resubmit(id, clean);
  },
};
