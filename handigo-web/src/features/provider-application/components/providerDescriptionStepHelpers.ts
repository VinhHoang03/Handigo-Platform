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

export const applyIdentityOcrSuggestion = (
  identity: ProviderApplicationPayload["identityDocument"],
  suggestion?: ProviderApplicationOcrSuggestion,
  previousSuggestion?: ProviderApplicationOcrSuggestion,
) => {
  if (!suggestion) return identity;

  const valueFor = <Field extends keyof ProviderApplicationOcrSuggestion & keyof typeof identity>(
    field: Field,
  ) => {
    const current = identity[field];
    const detected = suggestion[field];
    return detected && (!current || current === previousSuggestion?.[field])
      ? detected
      : current;
  };

  return {
    ...identity,
    documentNumber: valueFor("documentNumber") || "",
    fullName: valueFor("fullName") || "",
    issuedPlace: valueFor("issuedPlace") || "",
    issuedAt: valueFor("issuedAt") || "",
    expiresAt: valueFor("expiresAt") || "",
    dateOfBirth: valueFor("dateOfBirth") || "",
    gender: valueFor("gender"),
    nationality: valueFor("nationality") || "",
    placeOfOrigin: valueFor("placeOfOrigin") || "",
    placeOfResidence: valueFor("placeOfResidence") || "",
  };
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
