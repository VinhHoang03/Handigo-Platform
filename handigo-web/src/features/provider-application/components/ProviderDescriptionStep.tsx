import type { Dispatch, SetStateAction } from "react";
import type {
  Category,
  OcrDocumentKind,
  ProviderApplicationAssetUpload,
  ProviderApplicationCertificate,
  ProviderApplicationPayload,
} from "../types/providerApplication.types";
import {
  getProviderApplicationDateErrors,
  todayDate,
} from "../utils/providerApplicationValidation";
import { ProviderCertificatesSection } from "./ProviderCertificatesSection";
import { ProviderIdentityDocumentSection } from "./ProviderIdentityDocumentSection";
import {
  emptyCertificate,
  formatExperienceYears,
} from "./providerDescriptionStepHelpers";
import { useProviderDescriptionUploads } from "./useProviderDescriptionUploads";

type UploadPurpose = "identity" | "certificate";

type ProviderDescriptionStepProps = {
  form: ProviderApplicationPayload;
  categories: Category[];
  onChange: Dispatch<SetStateAction<ProviderApplicationPayload>>;
  onUploadAsset: (
    file: File,
    purpose: UploadPurpose,
    documentKind: OcrDocumentKind,
  ) => Promise<ProviderApplicationAssetUpload>;
};

export function ProviderDescriptionStep({
  form,
  categories,
  onChange,
  onUploadAsset,
}: ProviderDescriptionStepProps) {
  const {
    uploadingKey,
    uploadIdentity,
    uploadCertificate,
  } = useProviderDescriptionUploads(onChange, onUploadAsset, form.certificates);
  const identity = form.identityDocument;
  const documentNumber = identity.documentNumber.trim();
  const dateErrors = getProviderApplicationDateErrors(form);
  const today = todayDate();

  const selectedNames = categories
    .flatMap((category) => category.services || [])
    .filter((service) => form.serviceIds.includes(service._id))
    .map((service) => service.name);

  const updateIdentity = (
    value: Partial<ProviderApplicationPayload["identityDocument"]>,
  ) => {
    onChange((current) => ({
      ...current,
      identityDocument: {
        ...(value.type && value.type !== current.identityDocument.type
          ? { documentNumber: "", fullName: "" }
          : current.identityDocument),
        ...value,
        type: value.type ?? current.identityDocument.type,
      },
    }));
  };

  const updateCertificate = (
    index: number,
    value: Partial<ProviderApplicationCertificate>,
  ) => {
    onChange((current) => ({
      ...current,
      certificates: current.certificates.map((certificate, currentIndex) =>
        currentIndex === index ? { ...certificate, ...value } : certificate,
      ),
    }));
  };

  const filledCertificates = form.certificates.filter(
    (certificate) => certificate.title.trim() || certificate.imageUrls.length,
  );

  return (
    <section className="space-y-6">
      <div>
        <h2 className="text-headline-md font-bold">
          Giới thiệu và hồ sơ xác thực
        </h2>
        <p className="mt-1 text-on-surface-variant">
          Quét giấy tờ để hệ thống tự điền thông tin, sau đó kiểm tra trước khi
          gửi.
        </p>
      </div>


      <ProviderIdentityDocumentSection
        identity={identity}
        dateErrors={dateErrors.identity}
        today={today}
        uploadingKey={uploadingKey}
        description={form.description}
        onUpdateIdentity={updateIdentity}
        onUploadIdentity={uploadIdentity}
        onDescriptionChange={(description) =>
          onChange((current) => ({ ...current, description }))
        }
      />

      <ProviderCertificatesSection
        certificates={form.certificates}
        uploadingKey={uploadingKey}
        onAddCertificate={() =>
          onChange((current) => ({
            ...current,
            certificates: [...current.certificates, emptyCertificate()],
          }))
        }
        onRemoveCertificate={(index) =>
          onChange((current) => ({
            ...current,
            certificates: current.certificates.filter(
              (_, currentIndex) => currentIndex !== index,
            ),
          }))
        }
        onUpdateCertificate={updateCertificate}
        onUploadCertificate={(index, file, replace) =>
          void uploadCertificate(index, file, replace)
        }
      />

      <div className="space-y-2 rounded-2xl bg-surface-container-low p-4 text-sm">
        <p>
          <b>Kinh nghiệm:</b> {formatExperienceYears(form.experienceYears)}
        </p>
        <p>
          <b>Dịch vụ:</b> {selectedNames.join(", ") || "Chưa chọn"}
        </p>
        <p>
          <b>Giấy tờ:</b>{" "}
          {documentNumber.length > 3
            ? `•••• ${documentNumber.slice(-3)}`
            : (documentNumber ? "••••" : "Chưa nhập số giấy tờ")}
        </p>
        <p>
          <b>Chứng chỉ:</b> {filledCertificates.length} mục
        </p>
      </div>
    </section>
  );
}
