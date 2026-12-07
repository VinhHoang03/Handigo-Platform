import type { NextFunction, Request, Response } from "express";
import { requireRequestUser } from "../middlewares/authContext";
import * as knowledge from "../services/adminKnowledge.service";
import { knowledgeDocumentId, knowledgeListQuerySchema, previewKnowledgeUploadSchema, publishKnowledgeUploadSchema } from "../validations/adminKnowledge.validator";

export async function list(req: Request, res: Response, next: NextFunction) {
  try {
    const { page } = knowledgeListQuerySchema.parse(req.query);
    return res.set("Cache-Control", "no-store").json({ success: true, data: await knowledge.listKnowledgeUploads(page) });
  } catch (error) {
    return next(error);
  }
}

export async function preview(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await knowledge.previewKnowledgeUpload(requireRequestUser(req).id, previewKnowledgeUploadSchema.parse(req.body), req.file);
    return res.set("Cache-Control", "no-store").json({ success: true, data });
  } catch (error) {
    return next(error);
  }
}

export async function publish(req: Request, res: Response, next: NextFunction) {
  try {
    const { previewId } = publishKnowledgeUploadSchema.parse(req.body);
    const data = await knowledge.publishKnowledgeUpload(requireRequestUser(req).id, previewId);
    return res.status(202).json({ success: true, data });
  } catch (error) {
    return next(error);
  }
}

export async function revoke(req: Request, res: Response, next: NextFunction) {
  try {
    await knowledge.revokeKnowledgeUpload(knowledgeDocumentId.parse(req.params.id));
    return res.json({ success: true, data: null });
  } catch (error) {
    return next(error);
  }
}

export async function retry(req: Request, res: Response, next: NextFunction) {
  try {
    await knowledge.retryKnowledgeUpload(knowledgeDocumentId.parse(req.params.id));
    return res.status(202).json({ success: true, data: null });
  } catch (error) {
    return next(error);
  }
}
