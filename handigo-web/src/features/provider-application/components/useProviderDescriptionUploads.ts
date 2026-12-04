import { useToast, useToastFeedback } from "@/components/common/Toast";
import { useState, type Dispatch, type SetStateAction } from "react";
import { getErrorMessage } from "@/utils/apiError";
import type {
  OcrDocumentKind,
  ProviderApplicationAssetUpload,
  ProviderApplicationPayload,
} from "../types/providerApplication.types";
import {
  fillCertificateEmptyFields,
  fillIdentityEmptyFields,
} from "./providerDescriptionStepHelpers";

type UploadPurpose = "identity" | "certificate";

/**
 * Gom trạng thái + logic tải giấy tờ/chứng chỉ lên và tự điền OCR cho
 * bước "Giới thiệu và hồ sơ xác thực". Tách khỏi component để giữ file
 * chính dưới 200 dòng, hành vi giữ nguyên 100% so với bản gốc.
 */
export function useProviderDescriptionUploads(
  onChange: Dispatch<SetStateAction<ProviderApplicationPayload>>,
  onUploadAsset: (
    file: File,
    purpose: UploadPurpose,
    documentKind: OcrDocumentKind,
  ) => Promise<ProviderApplicationAssetUpload>,
) {
  const { addToast } = useToast();
  const [uploadingKey, setUploadingKey] = useState("");
  const [uploadError, setUploadError] = useToastFeedback<string>("", "error");

  const uploadIdentity = async (
    key: string,
    kind: Exclude<OcrDocumentKind, "certificate">,
    file: File,
  ) => {
    try {
      setUploadError("");
      setUploadingKey(key);
      const uploaded = await onUploadAsset(file, "identity", kind);
      onChange((current) => {
        const nextIdentity = fillIdentityEmptyFields(
          current.identityDocument,
          uploaded.ocrSuggestion,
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
      setUploadingKey("");
    }
  };

  const uploadCertificate = async (index: number, file: File) => {
    const key = `certificate-${index}`;
    try {
      setUploadError("");
      setUploadingKey(key);
      const uploaded = await onUploadAsset(file, "certificate", "certificate");
      onChange((current) => ({
        ...current,
        certificates: current.certificates.map((certificate, currentIndex) => {
          if (currentIndex !== index) return certificate;
          const filled = fillCertificateEmptyFields(
            certificate,
            uploaded.ocrSuggestion,
          );
          return { ...filled, imageUrls: [...filled.imageUrls, uploaded.url!] };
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
      setUploadingKey("");
    }
  };

  return { uploadingKey, uploadError, uploadIdentity, uploadCertificate };
}
