import { Plus, Trash2, UploadCloud } from "lucide-react";
import { FloatingInput } from "@/components/common/FloatingField";
import type { ProviderApplicationCertificate } from "../types/providerApplication.types";
import { UploadedAsset } from "./ProviderApplicationUploadControls";
import { certificateProfessionalFields, getCertificatePracticeScopes } from "./providerDescriptionStepHelpers";

type ProviderCertificatesSectionProps = {
  certificates: ProviderApplicationCertificate[];
  uploadingKey: string;
  onAddCertificate: () => void;
  onRemoveCertificate: (index: number) => void;
  onUpdateCertificate: (
    index: number,
    value: Partial<ProviderApplicationCertificate>,
  ) => void;
  onUploadCertificate: (index: number, file: File, replace?: boolean) => void;
};

export function ProviderCertificatesSection({
  certificates,
  uploadingKey,
  onAddCertificate,
  onRemoveCertificate,
  onUpdateCertificate,
  onUploadCertificate,
}: ProviderCertificatesSectionProps) {
  return (
    <div className="space-y-4 rounded-2xl border border-outline-variant/50 bg-surface-container-lowest p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-title-md font-bold">Chứng chỉ nghề nghiệp</h3>
          <p className="mt-1 text-sm text-on-surface-variant">
            Chứng chỉ là tùy chọn.
          </p>
        </div>
        <button
          type="button"
          className="btn-secondary min-h-10 px-3 py-2"
          disabled={Boolean(uploadingKey)}
          onClick={onAddCertificate}
        >
          <Plus size={18} /> Thêm chứng chỉ
        </button>
      </div>

      {certificates.length === 0 ? (
        <p className="rounded-lg border border-dashed border-outline-variant/60 bg-surface-container-low p-4 text-sm text-on-surface-variant">
          Chưa có chứng chỉ.
        </p>
      ) : (
        <div className="space-y-4">
          {certificates.map((certificate, index) => {
            const key = `certificate-${index}`;
            const hasFiles = certificate.imageUrls.length > 0;
            const scopes = getCertificatePracticeScopes(certificate);
            const updateScopes = (practiceScopes: typeof scopes) =>
              onUpdateCertificate(index, { practiceScopes, practiceField: "", practiceGrade: "" });
            return (
              <div
                key={index}
                className="space-y-4 rounded-xl border border-outline-variant/40 bg-surface-container-low p-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <p className="font-bold">Chứng chỉ {index + 1}</p>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 text-sm font-bold text-error hover:underline"
                    disabled={Boolean(uploadingKey)}
                    onClick={() => onRemoveCertificate(index)}
                  >
                    <Trash2 size={16} /> Xóa
                  </button>
                </div>

                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs font-bold uppercase text-on-surface-variant">
                      Ảnh hoặc tài liệu chứng chỉ
                    </p>
                    <div className="flex flex-wrap gap-2">
                    <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg bg-primary px-3 py-2 text-sm font-bold text-on-primary transition hover:bg-primary/90">
                      <UploadCloud size={17} />
                      {uploadingKey === key ? "Đang tải và OCR..." : hasFiles ? "Thêm tệp" : "Tải lên"}
                      <input
                        type="file"
                        accept="image/*,.pdf,.doc,.docx"
                        disabled={Boolean(uploadingKey)}
                        className="sr-only"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          event.currentTarget.value = "";
                          if (file) onUploadCertificate(index, file);
                        }}
                      />
                    </label>
                    {hasFiles && (
                      <label className="btn-secondary min-h-10 cursor-pointer px-3 py-2 text-sm">
                        Thay chứng chỉ
                        <input
                          type="file"
                          accept="image/*,.pdf,.doc,.docx"
                          disabled={Boolean(uploadingKey)}
                          className="sr-only"
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            event.currentTarget.value = "";
                            if (file) onUploadCertificate(index, file, true);
                          }}
                        />
                      </label>
                    )}
                    </div>
                  </div>
                  {certificate.imageUrls.length > 0 ? (
                    <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
                      {certificate.imageUrls.map((url) => (
                        <UploadedAsset
                          key={url}
                          url={url}
                          label={certificate.title || "Chứng chỉ"}
                          onRemove={() =>
                            onUpdateCertificate(index, {
                              imageUrls: certificate.imageUrls.filter(
                                (item) => item !== url,
                              ),
                            })
                          }
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-lg border border-dashed border-outline-variant/60 bg-surface-container-lowest p-5 text-center text-sm text-on-surface-variant">
                      Chưa có tệp chứng chỉ.
                    </div>
                  )}
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <FloatingInput
                    id={`application-certificate-title-${index}`}
                    label="Tên chứng chỉ"
                    value={certificate.title}
                    onValueChange={(title) =>
                      onUpdateCertificate(index, { title })
                    }
                  />
                  <FloatingInput
                    id={`application-certificate-number-${index}`}
                    label="Số chứng chỉ"
                    value={certificate.certificateNumber || ""}
                    onValueChange={(certificateNumber) =>
                      onUpdateCertificate(index, { certificateNumber })
                    }
                  />
                  <FloatingInput
                    id={`application-certificate-issuer-${index}`}
                    label="Đơn vị cấp"
                    value={certificate.issuer || ""}
                    onValueChange={(issuer) =>
                      onUpdateCertificate(index, { issuer })
                    }
                  />
                  {certificateProfessionalFields.map(({ key: field, label, maxLength }) => (
                    <FloatingInput
                      key={field}
                      id={`application-certificate-${field}-${index}`}
                      label={label}
                      value={certificate[field] || ""}
                      maxLength={maxLength}
                      onValueChange={(value) => onUpdateCertificate(index, { [field]: value })}
                    />
                  ))}
                </div>
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-semibold">Nội dung được phép hành nghề</h4>
                    <button
                      type="button"
                      className="btn-secondary min-h-10 px-3 py-2 text-sm"
                      disabled={scopes.length >= 50}
                      onClick={() => updateScopes([...scopes, { field: "" }])}
                    >
                      <Plus size={16} /> Thêm lĩnh vực
                    </button>
                  </div>
                  {scopes.map((scope, scopeIndex) => (
                    <div key={scopeIndex} className="space-y-2 rounded-lg border border-outline-variant/50 p-3">
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        {([
                          { field: "field", label: "Lĩnh vực hành nghề", maxLength: 500 },
                          { field: "grade", label: "Hạng", maxLength: 50 },
                          { field: "validFrom", label: "Có hiệu lực từ", type: "date" },
                          { field: "validUntil", label: "Có hiệu lực đến", type: "date", min: scope.validFrom },
                        ] as const).map(({ field, label, ...inputProps }) => (
                          <FloatingInput
                            key={field}
                            id={`application-certificate-${index}-scope-${scopeIndex}-${field}`}
                            label={label}
                            value={scope[field] || ""}
                            onValueChange={(value) => updateScopes(scopes.map((item, itemIndex) =>
                              itemIndex === scopeIndex ? { ...item, [field]: value } : item,
                            ))}
                            {...inputProps}
                          />
                        ))}
                      </div>
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 text-sm font-bold text-error"
                        onClick={() => updateScopes(scopes.filter((_, itemIndex) => itemIndex !== scopeIndex))}
                      >
                        <Trash2 size={16} /> Xóa lĩnh vực
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
