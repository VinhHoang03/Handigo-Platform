import { useToast, useToastFeedback } from "@/components/common/Toast";
import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import { getErrorMessage } from "@/utils/apiError";
import type {
  OcrDocumentKind,
  ProviderApplicationAssetUpload,
  ProviderApplicationCertificate,
  ProviderApplicationOcrSuggestion,
  ProviderApplicationPayload,
} from "../types/providerApplication.types";
import {
  applyIdentityOcrSuggestion,
  emptyCertificate,
  fillCertificateEmptyFields,
} from "./providerDescriptionStepHelpers";

type UploadPurpose = "identity" | "certificate";
type IdentityOcrKind = Exclude<OcrDocumentKind, "certificate">;

/**
 * Xử lý tải giấy tờ, chứng chỉ và tự điền OCR cho hồ sơ xác thực.
 */
export function useProviderDescriptionUploads(
  onChange: Dispatch<SetStateAction<ProviderApplicationPayload>>,
  onUploadAsset: (
    file: File,
    purpose: UploadPurpose,
    documentKind: OcrDocumentKind,
  ) => Promise<ProviderApplicationAssetUpload>,
  certificates: ProviderApplicationCertificate[],
) {
  const { addToast } = useToast();
  const [uploadingKey, setUploadingKey] = useState("");
  const [uploadError, setUploadError] = useToastFeedback<string>("", "error");
  const previousIdentityOcr = useRef<Partial<Record<IdentityOcrKind, ProviderApplicationOcrSuggestion>>>({});
  const certificateUrlsByHash = useRef(new Map<string, Set<string>>());
  const uploadInProgress = useRef(false);

  const uploadIdentity = async (
    key: string,
    kind: IdentityOcrKind,
    file: File,
  ) => {
    if (uploadInProgress.current) return;
    uploadInProgress.current = true;
    try {
      setUploadError("");
      setUploadingKey(key);
      const uploaded = await onUploadAsset(file, "identity", kind);
      const suggestion = uploaded.ocrSuggestion;
      const previousSuggestion = previousIdentityOcr.current[kind];
      if (suggestion) {
        previousIdentityOcr.current[kind] = { ...previousSuggestion, ...suggestion };
      }

      onChange((current) => {
        const documentType = kind === "passport" ? "passport" : "cccd";
        if (current.identityDocument.type !== documentType) return current;

        const nextIdentity = applyIdentityOcrSuggestion(
          current.identityDocument,
          suggestion,
          previousSuggestion,
        );
        return { ...current, identityDocument: nextIdentity };
      });
      const warning = uploaded.ocrSuggestion?.warnings.join(" ");
      addToast(
        warning || (uploaded.ocrSuggestion
          ? "OCR hoàn tất. Bạn có thể kiểm tra và chỉnh sửa thông tin."
          : "Chưa đọc được thông tin từ giấy tờ. Vui lòng nhập thông tin thủ công."),
        warning || !uploaded.ocrSuggestion ? "info" : "success",
      );
    } catch (error) {
      setUploadError(getErrorMessage(error, "Không thể đọc giấy tờ."));
    } finally {
      uploadInProgress.current = false;
      setUploadingKey("");
    }
  };

  const uploadCertificate = async (index: number, file: File, replace = false) => {
    if (uploadInProgress.current) return;
    uploadInProgress.current = true;
    const key = `certificate-${index}`;
    try {
      setUploadError("");
      setUploadingKey(key);
      if (file.size > 10 * 1024 * 1024) {
        setUploadError("Tệp chứng chỉ không được vượt quá 10 MB.");
        return;
      }
      const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
      const hash = Array.from(new Uint8Array(digest)).join(",");
      const matchingUrls = certificateUrlsByHash.current.get(hash);
      if (matchingUrls && certificates.some((certificate, currentIndex) =>
        (!replace || currentIndex !== index) &&
        certificate.imageUrls.some((url) => matchingUrls.has(url)),
      )) {
        setUploadError("Tệp này đã được tải lên trong hồ sơ.");
        return;
      }

      const uploaded = await onUploadAsset(file, "certificate", "certificate");
      const url = uploaded.url;
      if (!url) throw new Error("Không nhận được đường dẫn tệp chứng chỉ.");
      certificateUrlsByHash.current.set(hash, new Set([...(matchingUrls ?? []), url]));
      onChange((current) => ({
        ...current,
        certificates: current.certificates.map((certificate, currentIndex) => {
          if (currentIndex !== index) return certificate;
          if (current.certificates.some((item, itemIndex) =>
            (!replace || itemIndex !== index) && item.imageUrls.includes(url),
          )) return certificate;
          const filled = fillCertificateEmptyFields(
            replace ? emptyCertificate() : certificate,
            uploaded.ocrSuggestion,
          );
          return { ...filled, imageUrls: [...filled.imageUrls, url] };
        }),
      }));
      const warning = uploaded.ocrSuggestion?.warnings.join(" ");
      addToast(
        warning || (uploaded.ocrSuggestion
          ? "OCR hoàn tất. Bạn có thể kiểm tra và chỉnh sửa thông tin."
          : "Đã tải chứng chỉ lên nhưng chưa đọc được thông tin OCR. Vui lòng nhập thông tin thủ công."),
        warning || !uploaded.ocrSuggestion ? "info" : "success",
      );
    } catch (error) {
      setUploadError(getErrorMessage(error, "Không thể tải chứng chỉ lên."));
    } finally {
      uploadInProgress.current = false;
      setUploadingKey("");
    }
  };

  return { uploadingKey, uploadError, uploadIdentity, uploadCertificate };
}
