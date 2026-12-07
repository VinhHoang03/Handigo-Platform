import type { ProviderApplicationPayload } from '../types/providerApplication.types';

export interface DateFieldErrors {
  issuedAt?: string;
  expiresAt?: string;
  dateOfBirth?: string;
}

const localDate = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const todayDate = () => localDate(new Date());

const isValidDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number(value.slice(0, 4)) > 0 && Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

export const validateDateFields = (
  issuedAt?: string,
  expiresAt?: string,
): DateFieldErrors => {
  const errors: DateFieldErrors = {};
  const today = todayDate();

  if (issuedAt && !isValidDate(issuedAt)) errors.issuedAt = 'Ngày cấp không hợp lệ.';
  if (expiresAt && !isValidDate(expiresAt)) errors.expiresAt = 'Ngày hết hạn không hợp lệ.';

  if (issuedAt && !errors.issuedAt && issuedAt > today) {
    errors.issuedAt = 'Ngày cấp không được sau ngày hiện tại.';
  }
  if (expiresAt && !errors.expiresAt && expiresAt < today) {
    errors.expiresAt = 'Tài liệu đã hết hạn.';
  }
  if (issuedAt && expiresAt && !errors.issuedAt && !errors.expiresAt && expiresAt <= issuedAt) {
    errors.expiresAt = 'Ngày hết hạn phải sau ngày cấp.';
  }

  return errors;
};

export const getProviderApplicationDateErrors = (
  form: ProviderApplicationPayload,
) => ({
  identity: {
    ...validateDateFields(
      form.identityDocument.issuedAt,
      form.identityDocument.expiresAt,
    ),
    ...(form.identityDocument.dateOfBirth &&
    (!isValidDate(form.identityDocument.dateOfBirth) || form.identityDocument.dateOfBirth > todayDate())
      ? { dateOfBirth: !isValidDate(form.identityDocument.dateOfBirth) ? 'Ngày sinh không hợp lệ.' : 'Ngày sinh không được sau ngày hiện tại.' }
      : {}),
  },
});

export const hasProviderApplicationDateErrors = (
  form: ProviderApplicationPayload,
) => {
  const errors = getProviderApplicationDateErrors(form);
  return Boolean(
    errors.identity.issuedAt ||
      errors.identity.expiresAt ||
      errors.identity.dateOfBirth,
  );
};

export const getProviderApplicationSubmissionErrors = (form: ProviderApplicationPayload) => {
  const errors: string[] = [];
  if (!form.serviceIds.length) errors.push('Chọn ít nhất một dịch vụ ở bước 1.');
  if (!form.description.trim()) errors.push('Nhập mô tả kinh nghiệm.');
  if (!form.identityDocument.documentNumber.trim()) errors.push('Nhập số giấy tờ định danh.');
  if (!form.identityDocument.fullName.trim()) errors.push('Nhập họ tên trên giấy tờ.');
  form.certificates.forEach((certificate, index) => {
    const filled = certificate.title.trim() || certificate.certificateNumber?.trim() ||
      certificate.decisionNumber?.trim() ||
      certificate.practiceScopes?.some((scope) => scope.field.trim() || scope.grade?.trim() || scope.validFrom || scope.validUntil) ||
      certificate.trainingInstitution?.trim() ||
      certificate.trainingMode?.trim() ||
      certificate.professionalQualification?.trim() ||
      certificate.practiceField?.trim() ||
      certificate.practiceGrade?.trim() ||
      certificate.issuer?.trim() || certificate.issuedAt || certificate.expiresAt || certificate.imageUrls.length;
    if (!filled) return;
    if (!certificate.title.trim()) errors.push(`Nhập tên chứng chỉ ${index + 1} hoặc xóa mục này.`);
    if (!certificate.imageUrls.length) errors.push(`Tải tệp chứng chỉ ${index + 1} hoặc xóa mục này.`);
    if (certificate.practiceScopes?.some((scope) =>
      (!scope.field.trim() && (scope.grade?.trim() || scope.validFrom || scope.validUntil)) ||
      (scope.validFrom && scope.validUntil && scope.validUntil < scope.validFrom),
    )) {
      errors.push(`Kiểm tra tên lĩnh vực và thời hạn của chứng chỉ ${index + 1}.`);
    }
  });
  if (hasProviderApplicationDateErrors(form)) errors.push('Sửa các ngày không hợp lệ được đánh dấu trong hồ sơ.');
  return errors;
};
