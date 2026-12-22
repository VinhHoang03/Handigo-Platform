import { Router } from "express";
import * as providerApplicationController from "../controllers/providerApplication.controller";
import { authMiddleware } from "../middlewares/auth.middleware";
import { roleMiddleware } from "../middlewares/role.middleware";
import { validate } from "../middlewares/validate.middleware";
import {
  createProviderApplicationSchema,
  providerApplicationIdParamSchema,
  saveProviderApplicationDraftSchema,
} from "../validations/providerApplication.validator";

const router = Router();

router.post(
  "/",
  authMiddleware,
  roleMiddleware("CUSTOMER", "PROVIDER"),
  validate(createProviderApplicationSchema),
  providerApplicationController.createApplication,
);

router.get(
  "/me",
  authMiddleware,
  roleMiddleware("CUSTOMER", "PROVIDER"),
  providerApplicationController.getMyApplication,
);

router.get(
  "/me/history",
  authMiddleware,
  roleMiddleware("CUSTOMER", "PROVIDER"),
  providerApplicationController.getMyApplications,
);

router.get(
  "/:id",
  authMiddleware,
  roleMiddleware("CUSTOMER", "PROVIDER"),
  validate(providerApplicationIdParamSchema, "params"),
  providerApplicationController.getMyApplicationById,
);

router.get("/:id/identity-number", authMiddleware, roleMiddleware("CUSTOMER", "PROVIDER"), providerApplicationController.getIdentityNumber);
router.get("/:id/certificates/:certificateId/number", authMiddleware, roleMiddleware("CUSTOMER", "PROVIDER"), providerApplicationController.getCertificateNumber);
router.get("/:id/edit-numbers", authMiddleware, roleMiddleware("CUSTOMER", "PROVIDER"), providerApplicationController.getMyEditNumbers);

router.patch(
  "/:id/resubmit",
  authMiddleware,
  roleMiddleware("CUSTOMER", "PROVIDER"),
  validate(providerApplicationIdParamSchema, "params"),
  validate(createProviderApplicationSchema),
  providerApplicationController.resubmitApplication,
);

router.patch(
  "/me/draft",
  authMiddleware,
  roleMiddleware("CUSTOMER", "PROVIDER"),
  validate(saveProviderApplicationDraftSchema),
  providerApplicationController.saveDraftApplication,
);

router.delete(
  "/me/draft",
  authMiddleware,
  roleMiddleware("CUSTOMER", "PROVIDER"),
  providerApplicationController.deleteDraftApplication,
);

export default router;
