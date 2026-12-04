import type { ProviderApplicationCertificate } from "../types/providerApplication.types";
import { getCertificatePracticeScopes } from "./providerDescriptionStepHelpers";
import { formatDate } from "./providerApplicationHistoryHelpers";

export function CertificatePracticeScopeList({ certificate }: {
  certificate: Pick<ProviderApplicationCertificate, "practiceScopes" | "practiceField" | "practiceGrade" | "issuedAt" | "expiresAt">;
}) {
  const scopes = getCertificatePracticeScopes(certificate);
  if (!scopes.length) return null;

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-outline-variant/50">
            <th scope="col" className="p-2">Lĩnh vực hành nghề</th>
            <th scope="col" className="p-2">Hạng</th>
            <th scope="col" className="p-2">Từ ngày</th>
            <th scope="col" className="p-2">Đến ngày</th>
          </tr>
        </thead>
        <tbody>
          {scopes.map((scope, index) => (
            <tr key={index} className="border-b border-outline-variant/30">
              <td className="p-2">{scope.field || "Chưa cập nhật"}</td>
              <td className="p-2">{scope.grade || "Chưa cập nhật"}</td>
              <td className="whitespace-nowrap p-2">{formatDate(scope.validFrom)}</td>
              <td className="whitespace-nowrap p-2">{formatDate(scope.validUntil)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
