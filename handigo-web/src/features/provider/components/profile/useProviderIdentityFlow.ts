import { useToast, useToastFeedback } from "@/components/common/Toast";
import { useState, type Dispatch, type FormEvent, type SetStateAction } from "react";
import { getErrorMessage } from "@/utils/apiError";
import { providerProfileApi } from "../../api/providerProfile.api";
import type { ProviderProfileResponse, SubmitIdentityPayload } from "../../types/provider.types";
import {
  documentLast4,
  emptyIdentityForm,
  fillIdentityEmptyFields,
  optional,
  toIdentityForm,
  type IdentityForm,
} from "../../utils/providerProfilePage";

type UseProviderIdentityFlowParams = {
  profile: ProviderProfileResponse | null;
  setProfile: Dispatch<SetStateAction<ProviderProfileResponse | null>>;
  setIsSaving: Dispatch<SetStateAction<boolean>>;
  uploadingAsset: string | null;
  setUploadingAsset: Dispatch<SetStateAction<string | null>>;
};

/** CCCD/passport identity document form: modal state, uploads, submit. */
export function useProviderIdentityFlow({
  profile,
  setProfile,
  setIsSaving,
  setUploadingAsset,
}: UseProviderIdentityFlowParams) {
  const { addToast } = useToast();
  const [identityForm, setIdentityForm] =
    useState<IdentityForm>(emptyIdentityForm);
  const [isIdentityModalOpen, setIsIdentityModalOpen] = useState(false);
  const [identityError, setIdentityError] = useToastFeedback<string>("", "error");

  async function openIdentityModal() {
    setIdentityError("");
    try {
      const identity = profile?.provider.identityDocument;
      const number = identity ? await providerProfileApi.getIdentityNumber() : null;
      setIdentityForm({ ...toIdentityForm(identity), documentNumber: number || "" });
      setIsIdentityModalOpen(true);
    } catch {
      setIdentityError("Không thể tải số giấy tờ. Vui lòng thử lại.");
    }
  }

  async function handleIdentityFileUpload(
    field: "frontImageUrl" | "backImageUrl" | "passportImageUrl",
    file: File,
  ) {
    setUploadingAsset(field);
    setIdentityError("");
    try {
      const documentKind =
        field === "frontImageUrl"
          ? "cccd_front"
          : field === "backImageUrl"
            ? "cccd_back"
            : "passport";
      const uploaded = await providerProfileApi.uploadImage(
        file,
        "identity",
        documentKind,
      );
      setIdentityForm((current) => ({
        ...fillIdentityEmptyFields(current, uploaded.ocrSuggestion),
        [field]: "",
      }));
      const warning = uploaded.ocrSuggestion?.warnings.join(" ");
      addToast(
        warning || "OCR hoàn tất. Bạn có thể kiểm tra và chỉnh sửa thông tin.",
        warning ? "info" : "success",
      );
      return true;
    } catch (uploadError) {
      setIdentityError(
        getErrorMessage(
          uploadError,
          "Không thể đọc giấy tờ. Vui lòng thử lại.",
        ),
      );
      return false;
    } finally {
      setUploadingAsset(null);
    }
  }

  async function handleIdentitySubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIdentityError("");

    if (!identityForm.documentNumber.trim()) {
      setIdentityError("Vui lòng nhập số giấy tờ.");
      return;
    }

    if (!identityForm.fullName.trim()) {
      setIdentityError("Vui lòng nhập họ tên trên giấy tờ.");
      return;
    }

    if (!identityForm.consentAccepted) {
      setIdentityError("Vui lòng xác nhận đồng ý xử lý dữ liệu giấy tờ.");
      return;
    }

    setIsSaving(true);
    try {
      const payload: SubmitIdentityPayload = {
        type: identityForm.type,
        documentNumber: optional(identityForm.documentNumber),
        numberLast4: documentLast4(identityForm.documentNumber),
        fullName: optional(identityForm.fullName),
        issuedPlace: optional(identityForm.issuedPlace),
        issuedAt: optional(identityForm.issuedAt),
        expiresAt: optional(identityForm.expiresAt),
        frontImageUrl:
          identityForm.type === "cccd"
            ? optional(identityForm.frontImageUrl)
            : undefined,
        backImageUrl:
          identityForm.type === "cccd"
            ? optional(identityForm.backImageUrl)
            : undefined,
        passportImageUrl:
          identityForm.type === "passport"
            ? optional(identityForm.passportImageUrl)
            : undefined,
        consentAccepted: identityForm.consentAccepted,
      };
      const nextProfile = await providerProfileApi.submitIdentity(payload);

      setProfile(nextProfile);
      setIdentityForm(emptyIdentityForm);
      setIsIdentityModalOpen(false);
      addToast("Đã gửi giấy tờ xác thực để xét duyệt.", "success");
    } catch (submitError) {
      setIdentityError(
        getErrorMessage(
          submitError,
          "Không thể gửi giấy tờ xác thực. Vui lòng thử lại.",
        ),
      );
    } finally {
      setIsSaving(false);
    }
  }

  return {
    identityForm,
    setIdentityForm,
    isIdentityModalOpen,
    setIsIdentityModalOpen,
    identityError,
    openIdentityModal,
    handleIdentityFileUpload,
    handleIdentitySubmit,
  };
}
