import type { Request, Response, NextFunction } from "express";
import multer from "multer";
import { maxKnowledgeUploadBytes } from "../ai/knowledge/ingestion/extract-upload";
import { AppError } from "../utils/appError";

const upload = multer({
  storage: multer.memoryStorage(),
  defParamCharset: "utf8",
  limits: { fileSize: maxKnowledgeUploadBytes, files: 1, fields: 3, fieldSize: 1024 },
}).single("file");

export function uploadKnowledgeFile(req: Request, res: Response, next: NextFunction) {
  upload(req, res, (error: unknown) => {
    if (!error) return next();
    if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
      return next(new AppError("Tệp tài liệu không được vượt quá 8 MB.", 413));
    }
    return next(new AppError("Không thể tiếp nhận tệp tài liệu.", 400));
  });
}
