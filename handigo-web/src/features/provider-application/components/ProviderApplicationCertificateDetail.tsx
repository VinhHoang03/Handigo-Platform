import { FileText } from "lucide-react";
import type { ProviderApplicationCertificate } from "../types/providerApplication.types";
import { DownloadButton } from "./ProviderApplicationIdentityDetail";
import { isImageUrl } from "./providerApplicationHistoryHelpers";
import { certificateProfessionalFields } from "./providerDescriptionStepHelpers";
import { CertificatePracticeScopeList } from "./CertificatePracticeScopeList";
import { ProtectedDocumentNumber } from "./ProtectedDocumentNumber";
import { providerApplicationApi } from "../api/providerApplication.api";

export function CertificateMetadata({
  certificate,
  loadNumber,
}: {
  certificate: ProviderApplicationCertificate;
  loadNumber?: () => Promise<string | null>;
}) {
  return (
    <div className="grid items-baseline gap-x-5 gap-y-2 break-words text-sm sm:grid-cols-2">
      <p className="min-w-0"><b>Tên chứng chỉ:</b> {certificate.title || "Chưa cập nhật"}</p>
      <ProtectedDocumentNumber label="Số chứng chỉ" last3={certificate.certificateNumberLast3} loadNumber={loadNumber} />
      <p className="min-w-0"><b>Đơn vị cấp:</b> {certificate.issuer || "Chưa cập nhật"}</p>
      {certificateProfessionalFields.map(({ key, label }) => certificate[key] && (
        <p key={key} className="min-w-0"><b>{label}:</b> {certificate[key]}</p>
      ))}
    </div>
  );
}

export function CertificateDetail({ applicationId, certificate }: {
  applicationId: string;
  certificate: ProviderApplicationCertificate;
}) {
  const certificateId = certificate._id || certificate.id;
  return (
    <div className="space-y-3 rounded-xl border border-outline-variant/40 p-4">
      <CertificateMetadata certificate={certificate} loadNumber={certificateId && certificate.certificateNumberLast3 !== undefined
        ? () => providerApplicationApi.certificateNumber(applicationId, certificateId)
        : undefined} />
      <CertificatePracticeScopeList certificate={certificate} />
      <div className="grid gap-3 sm:grid-cols-2">
        {certificate.imageUrls.map((url) => (
          <div key={url} className="rounded-lg bg-surface-container-low p-3">
            {isImageUrl(url) ? (
              <img
                src={url}
                alt={certificate.title}
                className="h-36 w-full rounded-lg object-cover"
              />
            ) : (
              <div className="flex h-36 items-center justify-center gap-2 text-primary">
                <FileText size={20} /> Tài liệu chứng chỉ
              </div>
            )}

            <div className="mt-3 flex flex-wrap gap-2">
              <a
                href={url}
                target="_blank"
                rel="noreferrer"
                className="btn-secondary min-h-10 px-3 py-2 text-sm"
              >
                Xem
              </a>
              <DownloadButton url={url} label="chứng chỉ" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
