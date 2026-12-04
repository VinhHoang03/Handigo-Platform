import type { ApplicationCertificate } from "../../types/admin.types";
import { AssetPreview } from "./AssetPreview";
import { adminApi } from "../../api/admin.api";
import { CertificateMetadata } from "@/features/provider-application/components/ProviderApplicationCertificateDetail";
import { CertificatePracticeScopeList } from "@/features/provider-application/components/CertificatePracticeScopeList";

export function CertificateSection({ applicationId, certificates = [] }: { applicationId: string; certificates?: ApplicationCertificate[] }) {
  if (!certificates.length) {
    return (
      <div className="rounded-2xl border border-dashed border-outline-variant/60 p-4 text-sm text-on-surface-variant">
        Hồ sơ chưa có chứng chỉ.
      </div>
    );
  }

  return (
    <section className="space-y-3">
      <h3 className="font-bold">Chứng chỉ nghề nghiệp</h3>
      {certificates.map((certificate, index) => {
        const certificateId = certificate._id || certificate.id;
        return (
          <div key={certificateId || index} className="space-y-3 rounded-2xl border border-outline-variant/50 p-4">
            <CertificateMetadata certificate={certificate} loadNumber={certificateId && certificate.certificateNumberLast3 !== undefined
              ? () => adminApi.applicationCertificateNumber(applicationId, certificateId)
              : undefined} />
            <CertificatePracticeScopeList certificate={certificate} />
            {certificate.description && (
              <p className="rounded-lg bg-surface-container-low p-3 text-sm">{certificate.description}</p>
            )}
            {certificate.imageUrls.length > 0 && (
              <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
                {certificate.imageUrls.map((url) => <AssetPreview key={url} url={url} label={certificate.title} />)}
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
