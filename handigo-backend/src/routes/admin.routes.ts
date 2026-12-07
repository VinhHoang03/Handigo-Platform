import { Router } from "express";
import * as adminController from "../controllers/admin.controller";
import { getCertificateNumber, getIdentityNumber } from "../controllers/providerApplication.controller";
import * as serviceController from "../controllers/service.controller";
import * as categoryController from "../controllers/category.controller";
import * as complaintController from "../controllers/complaint.controller";
import * as reportController from "../controllers/report.controller";
import * as supportTicketController from "../controllers/supportTicket.controller";
import * as violationController from "../controllers/violation.controller";
import { authMiddleware } from "../middlewares/auth.middleware";
import { roleMiddleware } from "../middlewares/role.middleware";
import { validate } from "../middlewares/validate.middleware";
import {
  adminEntityIdParamSchema,
  adminOrderListQuerySchema,
  adminUserListQuerySchema,
  providerApplicationIdParamSchema,
  providerApplicationListQuerySchema,
  reviewProviderApplicationSchema,
  updateUserStatusSchema,
} from "../validations/admin.validator";
import {
  categoryIdSchema,
  categoryQuerySchema,
  createCategorySchema,
  updateCategorySchema,
} from "../validations/category.validator";
import {
  complaintIdSchema,
  complaintListQuerySchema,
  requestComplaintEvidenceSchema,
  updateComplaintStatusSchema,
} from "../validations/complaint.validator";
import {
  reportIdSchema,
  reportListQuerySchema,
  reviewReportSchema,
  requestReportEvidenceSchema,
} from "../validations/report.validator";
import {
  addSupportTicketResponseSchema,
  assignSupportTicketSchema,
  supportTicketIdSchema,
  supportTicketListQuerySchema,
  updateSupportTicketStatusSchema,
} from "../validations/supportTicket.validator";
import {
  createViolationSchema,
  violationIdSchema,
  violationListQuerySchema,
} from "../validations/violation.validator";
import { adminFeedbackListQuerySchema, moderationReportQuerySchema } from "../validations/feedback.validator";
import { getModerationReport } from "../controllers/feedback.controller";

const router = Router();

router.use(authMiddleware, roleMiddleware("ADMIN"));
router.get("/provider-applications/:id/identity-number", getIdentityNumber);
router.get("/provider-applications/:id/certificates/:certificateId/number", getCertificateNumber);
router.get("/orders", validate(adminOrderListQuerySchema, "query"), adminController.getOrders);
router.get("/orders/facets", validate(adminOrderListQuerySchema, "query"), adminController.getOrderFacets);
router.get("/orders/:id", validate(adminEntityIdParamSchema, "params"), adminController.getOrderDetail);

router.get("/services", serviceController.listServices);
router.get("/services/:id", serviceController.getServiceById);

router.get(
  "/users",
  validate(adminUserListQuerySchema, "query"),
  adminController.getUsers,
);
router.get(
  "/users/:id",
  validate(adminEntityIdParamSchema, "params"),
  adminController.getUserById,
);
router.patch(
  "/users/:id/status",
  validate(adminEntityIdParamSchema, "params"),
  validate(updateUserStatusSchema),
  adminController.updateUserStatus,
);

router.get("/feedbacks/moderation-report", validate(moderationReportQuerySchema, "query"), getModerationReport);

router.get(
  "/feedbacks/:id",
  validate(adminEntityIdParamSchema, "params"),
  adminController.getFeedbackDetail,
);

router.get(
  "/feedbacks",
  validate(adminFeedbackListQuerySchema, "query"),
  adminController.getFeedbacks,
);

router.get(
  "/reports",
  validate(reportListQuerySchema, "query"),
  reportController.getAdminReports,
);
router.get(
  "/reports/:id",
  validate(reportIdSchema, "params"),
  reportController.getAdminReportById,
);
router.post(
  "/reports/:id/reverify",
  validate(reportIdSchema, "params"),
  reportController.reverifyCustomerNoShow,
);
router.patch(
  "/reports/:id/review",
  validate(reportIdSchema, "params"),
  validate(reviewReportSchema),
  reportController.reviewReport,
);

router.get(
  "/complaints",
  validate(complaintListQuerySchema, "query"),
  complaintController.getAdminComplaints,
);
router.get(
  "/complaints/:id",
  validate(complaintIdSchema, "params"),
  complaintController.getAdminComplaintById,
);
router.patch(
  "/complaints/:id/status",
  validate(complaintIdSchema, "params"),
  validate(updateComplaintStatusSchema),
  complaintController.updateComplaintStatus,
);
router.patch(
  "/complaints/:id/request-evidence",
  validate(complaintIdSchema, "params"),
  validate(requestComplaintEvidenceSchema),
  complaintController.requestEvidence,
);

router.get(
  "/support-tickets",
  validate(supportTicketListQuerySchema, "query"),
  supportTicketController.getAdminSupportTickets,
);
router.get(
  "/support-tickets/:id",
  validate(supportTicketIdSchema, "params"),
  supportTicketController.getAdminSupportTicketById,
);
router.post(
  "/support-tickets/:id/responses",
  validate(supportTicketIdSchema, "params"),
  validate(addSupportTicketResponseSchema),
  supportTicketController.addSupportTicketResponse,
);
router.patch(
  "/support-tickets/:id/status",
  validate(supportTicketIdSchema, "params"),
  validate(updateSupportTicketStatusSchema),
  supportTicketController.updateSupportTicketStatus,
);
router.patch(
  "/support-tickets/:id/assign",
  validate(supportTicketIdSchema, "params"),
  validate(assignSupportTicketSchema),
  supportTicketController.assignSupportTicket,
);

router.get(
  "/violations",
  validate(violationListQuerySchema, "query"),
  violationController.getAdminViolations,
);
router.get(
  "/violations/:id",
  validate(violationIdSchema, "params"),
  violationController.getAdminViolationById,
);
router.post(
  "/violations",
  validate(createViolationSchema),
  violationController.createViolation,
);

router.get(
  "/categories",
  validate(categoryQuerySchema, "query"),
  categoryController.getCategories,
);
router.get(
  "/categories/:id",
  validate(categoryIdSchema, "params"),
  categoryController.getCategoryById,
);
router.post(
  "/categories",
  validate(createCategorySchema),
  categoryController.createCategory,
);
router.patch(
  "/categories/:id",
  validate(categoryIdSchema, "params"),
  validate(updateCategorySchema),
  categoryController.updateCategory,
);
router.delete(
  "/categories/:id",
  validate(categoryIdSchema, "params"),
  categoryController.deleteCategory,
);

router.get(
  "/provider-applications",
  validate(providerApplicationListQuerySchema, "query"),
  adminController.getProviderApplications,
);
router.get(
  "/provider-applications/:id",
  validate(providerApplicationIdParamSchema, "params"),
  adminController.getProviderApplicationById,
);
router.patch(
  "/provider-applications/:id/review",
  validate(providerApplicationIdParamSchema, "params"),
  validate(reviewProviderApplicationSchema),
  adminController.reviewProviderApplication,
);

router.get("/reports/:id/penalty-context", validate(reportIdSchema, "params"), reportController.getPenaltyContext);
router.patch("/reports/:id/request-evidence", validate(reportIdSchema, "params"), validate(requestReportEvidenceSchema), reportController.requestReportEvidence);

export default router;
