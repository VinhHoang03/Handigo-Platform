import { FloatingTextarea } from "@/components/common/FloatingField";
import type { DateFieldErrors } from "../utils/providerApplicationValidation";
import type {
  OcrDocumentKind,
  ProviderApplicationPayload,
} from "../types/providerApplication.types";
import { IdentityScanGroup, IdentityScanSlot } from "@/components/common/IdentityScanSlot";
import {
  IdentityDetailFields,
  IdentityTypeSelect,
} from "./ProviderIdentityFields";

type ProviderIdentityDocumentSectionProps = {
  identity: ProviderApplicationPayload["identityDocument"];
  dateErrors: DateFieldErrors;
  today: string;
  uploadingKey: string;
  description: string;
  onUpdateIdentity: (
    value: Partial<ProviderApplicationPayload["identityDocument"]>,
  ) => void;
  onUploadIdentity: (
    key: string,
    kind: Exclude<OcrDocumentKind, "certificate">,
    file: File,
  ) => Promise<boolean>;
  onDescriptionChange: (description: string) => void;
};

export function ProviderIdentityDocumentSection({
  identity,
  dateErrors,
  today,
  uploadingKey,
  description,
  onUpdateIdentity,
  onUploadIdentity,
  onDescriptionChange,
}: ProviderIdentityDocumentSectionProps) {
  return (
    <div className="space-y-5 rounded-2xl border border-outline-variant/50 bg-surface-container-lowest p-4 md:p-6">
      <div>
        <h3 className="text-title-md font-bold">
          Xác thực giấy tờ định danh
        </h3>
      </div>

      <IdentityTypeSelect
        value={identity.type}
        onChange={(type) => onUpdateIdentity({ type })}
      />

      <IdentityScanGroup>
        {identity.type === "cccd" ? (
          <>
            <IdentityScanSlot
              id="application-identity-front"
              label="Mặt trước CCCD"
              uploading={uploadingKey === "identity-front"}
              onScan={(file) =>
                onUploadIdentity("identity-front", "cccd_front", file)
              }
            />
            <IdentityScanSlot
              id="application-identity-back"
              label="Mặt sau CCCD"
              uploading={uploadingKey === "identity-back"}
              onScan={(file) =>
                onUploadIdentity("identity-back", "cccd_back", file)
              }
            />
          </>
        ) : (
          <IdentityScanSlot
            key="passport"
            id="application-identity-passport"
            label="Trang hộ chiếu"
            uploading={uploadingKey === "identity-passport"}
            onScan={(file) =>
              onUploadIdentity("identity-passport", "passport", file)
            }
          />
        )}
      </IdentityScanGroup>

      <IdentityDetailFields
        identity={identity}
        dateErrors={dateErrors}
        today={today}
        onUpdateIdentity={onUpdateIdentity}
      />

      <FloatingTextarea
        id="provider-description"
        rows={7}
        maxLength={2000}
        label="Mô tả kinh nghiệm"
        value={description}
        onValueChange={onDescriptionChange}
        hint={`${description.length}/2000 ký tự`}
      />
    </div>
  );
}
