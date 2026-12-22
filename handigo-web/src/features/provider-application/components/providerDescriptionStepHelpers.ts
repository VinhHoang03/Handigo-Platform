import type {
  ProviderApplicationCertificate,
  ProviderApplicationOcrSuggestion,
  ProviderApplicationPayload,
} from "../types/providerApplication.types";

export const emptyCertificate = (): ProviderApplicationCertificate => ({
  title: "",
  certificateNumber: "",
  issuer: "",
  imageUrls: [],
});

export const certificateProfessionalFields = [
  { key: "trainingMode", label: "Hệ đào tạo", maxLength: 100 },
  { key: "trainingInstitution", label: "Cơ sở đào tạo", maxLength: 200 },
  { key: "professionalQualification", label: "Trình độ chuyên môn", maxLength: 300 },
] as const;

export const getCertificatePracticeScopes = (
  certificate: Pick<ProviderApplicationCertificate, "practiceScopes" | "practiceField" | "practiceGrade" | "issuedAt" | "expiresAt">,
) => certificate.practiceScopes ?? (certificate.practiceField || certificate.practiceGrade ? [{
  field: certificate.practiceField || "",
  grade: certificate.practiceGrade,
  validFrom: certificate.issuedAt?.slice(0, 10),
  validUntil: certificate.expiresAt?.slice(0, 10),
}] : []);

export const isImageUrl = (url: string) =>
  /\.(png|jpe?g|webp|gif|avif)(\?|$)/i.test(url) ||
  url.includes("/image/upload/");

export const formatExperienceYears = (years: number) => {
  if (years === 2) return "1-2 năm";
  if (years === 5) return "3-5 năm";
  if (years >= 6) return "Trên 5 năm";
  return `${years} năm`;
};

const identityOcrTextFields = [
  "documentNumber",
  "fullName",
  "issuedPlace",
  "issuedAt",
  "expiresAt",
  "dateOfBirth",
  "nationality",
  "placeOfOrigin",
  "placeOfResidence",
] as const;

export const hasIdentityOcrValues = (
  type: ProviderApplicationPayload["identityDocument"]["type"],
  suggestion?: ProviderApplicationOcrSuggestion,
) => Boolean(suggestion?.gender || identityOcrTextFields.some((field) =>
  (type === "cccd" || field !== "placeOfResidence") && suggestion?.[field]?.trim(),
));

export const applyIdentityOcrSuggestion = (
  identity: ProviderApplicationPayload["identityDocument"],
  suggestion?: ProviderApplicationOcrSuggestion,
) => {
  if (!suggestion) return identity;

  const next = { ...identity, gender: suggestion.gender || identity.gender };
  for (const field of identityOcrTextFields) {
    const value = suggestion[field];
    next[field] = value?.trim() ? value : identity[field] || "";
  }
  return next;
};

export const fillCertificateEmptyFields = (
  certificate: ProviderApplicationCertificate,
  suggestion?: ProviderApplicationOcrSuggestion,
) => {
  if (!suggestion) return certificate;
  return {
    ...certificate,
    title: certificate.title || suggestion.title || "",
    certificateNumber:
      certificate.certificateNumber || suggestion.certificateNumber || "",
    issuer: certificate.issuer || suggestion.issuer || "",
    practiceScopes: getCertificatePracticeScopes(certificate).some((scope) =>
      scope.field.trim() || scope.grade?.trim() || scope.validFrom || scope.validUntil
    )
      ? certificate.practiceScopes
      : suggestion.practiceScopes ?? certificate.practiceScopes,
    trainingInstitution: certificate.trainingInstitution || suggestion.trainingInstitution || "",
    trainingMode: certificate.trainingMode || suggestion.trainingMode || "",
    professionalQualification: certificate.professionalQualification || suggestion.professionalQualification || "",
    practiceField: certificate.practiceField || suggestion.practiceField || "",
    practiceGrade: certificate.practiceGrade || suggestion.practiceGrade || "",
  };
};
