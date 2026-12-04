import { NextFunction, Request, Response } from "express";
import multer from "multer";
import cloudinary, { isCloudinaryConfigured } from "../configs/cloudinary";
import {
  extractDocumentSuggestion,
  OcrDocumentKind,
} from "../services/ocr.service";
import { createLogger } from "../utils/logger";
import { hasValidFileSignature } from "../utils/fileSignature";

const providerApplicationAssetLogger = createLogger("ProviderApplicationAssetUpload");
const UPLOAD_TIMEOUT_MS = 45_000;
const OCR_TIMEOUT_MS = 20_000;

const allowedMimeTypes = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

const folderByPurpose: Record<string, string> = {
  identity: "identity",
  certificate: "certificates",
};

const ocrKinds = new Set<OcrDocumentKind>([
  "cccd_front",
  "cccd_back",
  "passport",
  "certificate",
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!allowedMimeTypes.has(file.mimetype)) {
      callback(new Error("Chỉ chấp nhận ảnh, PDF, DOC và DOCX"));
      return;
    }

    callback(null, true);
  },
}).single("image");

const uploadBuffer = (buffer: Buffer, folder: string) =>
  new Promise<string>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder, resource_type: "auto" },
      (error, result) => {
        if (error || !result) {
          reject(error || new Error("Tải tệp lên Cloudinary thất bại"));
          return;
        }

        resolve(result.secure_url);
      },
    );

    stream.end(buffer);
  });

const withTimeout = async <T>(
  promise: Promise<T>,
  timeoutMs: number,
  message: string,
) => {
  let timeoutId: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(message)), timeoutMs);
  });

  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
};

export const uploadProviderApplicationAsset = (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  upload(req, res, async (error) => {
    if (error) {
      return res.status(400).json({ success: false, message: error.message });
    }

    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng chọn tệp cần tải lên",
      });
    }

    if (!hasValidFileSignature(req.file.buffer, req.file.mimetype)) {
      return res.status(400).json({
        success: false,
        message: "Nội dung tệp không khớp với định dạng đã khai báo",
      });
    }

    const purpose = String(req.body?.purpose || req.query?.purpose || "");
    const folder = folderByPurpose[purpose];

    if (!folder) {
      return res.status(400).json({
        success: false,
        message: "Mục đích tải tệp không hợp lệ",
      });
    }

    // Giấy tờ tùy thân chỉ dùng để OCR, không lưu lên dịch vụ lưu trữ.
    const storesFile = purpose !== "identity";
    if (storesFile && !isCloudinaryConfigured) {
      return res.status(503).json({
        success: false,
        message: "Dịch vụ lưu trữ ảnh chưa được cấu hình đầy đủ.",
      });
    }

    const requestedKind = String(req.body?.documentKind || "");
    try {
      const kind = ocrKinds.has(requestedKind as OcrDocumentKind)
        ? (requestedKind as OcrDocumentKind)
        : undefined;
      const kindMatchesPurpose =
        !kind ||
        (purpose === "certificate" && kind === "certificate") ||
        (purpose === "identity" && kind !== "certificate");
      if (!kindMatchesPurpose) {
        return res.status(400).json({
          success: false,
          message: "Loại tài liệu OCR không phù hợp với mục đích tải tệp",
        });
      }

      if (storesFile) {
        res.locals.imageUrl = await withTimeout(
          uploadBuffer(
            req.file.buffer,
            `handigo/provider-applications/${req.user!.id}/${folder}`,
          ),
          UPLOAD_TIMEOUT_MS,
          "Tải tệp lên dịch vụ lưu trữ quá thời gian cho phép",
        );
      }

      const supportsOcr = req.file.mimetype.startsWith("image/") || req.file.mimetype === "application/pdf";

      if (kind && supportsOcr) {
        try {
          res.locals.ocrSuggestion = await withTimeout(
            extractDocumentSuggestion(req.file.buffer, req.file.mimetype, kind),
            OCR_TIMEOUT_MS,
            "OCR tài liệu quá thời gian cho phép",
          );
          if (process.env.NODE_ENV !== "production") {
            providerApplicationAssetLogger.info("Google Cloud Vision OCR thành công.", {
              kind,
              mimetype: req.file.mimetype,
            });
          }
        } catch (error) {
          const message =
            error instanceof Error ? error.message : "Lỗi OCR không xác định";
          providerApplicationAssetLogger.error("Google Cloud Vision OCR thất bại.", error, {
            message,
          });
          res.locals.ocrSuggestion = {
            warnings: ["Không thể đọc tài liệu bằng OCR. Vui lòng nhập thông tin thủ công."],
          };
        }
      } else if (kind) {
        res.locals.ocrSuggestion = {
          warnings: ["Định dạng này không hỗ trợ OCR. Vui lòng nhập thông tin thủ công."],
        };
      }
      next();
    } catch (uploadError) {
      providerApplicationAssetLogger.error(
        "Không thể tải hồ sơ provider lên.",
        uploadError,
        {
          purpose,
          documentKind: requestedKind,
          mimetype: req.file.mimetype,
          fileSize: req.file.size,
        },
      );
      return res.status(502).json({
        success: false,
        message: "Không thể tải tệp lên",
      });
    }
  });
};
