import { Router } from "express";
import {
  createConfig,
  getAllConfigs,
  getConfigByKey,
  getPublicConfigs,
  previewOrderScan,
  scanOrders,
  updateConfig,
} from "../controllers/systemConfig.controller";
import { authMiddleware } from "../middlewares/auth.middleware";
import { roleMiddleware } from "../middlewares/role.middleware";
import * as knowledge from "../controllers/adminKnowledge.controller";
import { uploadKnowledgeFile } from "../middlewares/knowledgeUpload.middleware";
import { ocrRateLimit } from "../middlewares/rateLimit.middleware";

const systemConfigRoutes = Router();

systemConfigRoutes.get("/public", getPublicConfigs);
systemConfigRoutes.use(authMiddleware, roleMiddleware("ADMIN"));
systemConfigRoutes.get("/ai-knowledge/documents", knowledge.list);
systemConfigRoutes.post("/ai-knowledge/preview", ocrRateLimit, uploadKnowledgeFile, knowledge.preview);
systemConfigRoutes.post("/ai-knowledge/publish", knowledge.publish);
systemConfigRoutes.post("/ai-knowledge/:id/revoke", knowledge.revoke);
systemConfigRoutes.post("/ai-knowledge/:id/retry", knowledge.retry);
systemConfigRoutes.get("/", getAllConfigs);
systemConfigRoutes.get("/:key", getConfigByKey);
systemConfigRoutes.post("/", createConfig);
systemConfigRoutes.get("/orders/scan", previewOrderScan);
systemConfigRoutes.post("/orders/scan", scanOrders);
systemConfigRoutes.patch("/:key", updateConfig);

export default systemConfigRoutes;
