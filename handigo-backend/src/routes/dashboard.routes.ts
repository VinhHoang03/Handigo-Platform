import { Router } from "express";
import {
  getAdminOrders,
  getAdminInsights,
  getAdminMonthlyTrend,
  getAdminRecentOrders,
  getAdminUserPresence,
  getAdminPendingCounts,
  getAdminProviders,
  getAdminRevenue,
  getAdminRevenueInsights,
  getDashboardOverview,
  getCustomerDashboard,
  getProviderEarnings,
  updateProviderAvailability,
} from "../controllers/dashboard.controller";
import { authMiddleware } from "../middlewares/auth.middleware";
import { roleMiddleware } from "../middlewares/role.middleware";
import { resourceIntensiveRateLimit } from "../middlewares/rateLimit.middleware";
import { approvedProviderMiddleware } from "../middlewares/approvedProvider.middleware";

const dashboardRoutes = Router();

dashboardRoutes.use(authMiddleware);
dashboardRoutes.use(resourceIntensiveRateLimit);
dashboardRoutes.get("/overview", getDashboardOverview);
dashboardRoutes.get("/customer", roleMiddleware("CUSTOMER"), getCustomerDashboard);

dashboardRoutes.get("/insights", roleMiddleware("ADMIN"), getAdminInsights);
dashboardRoutes.get("/presence", roleMiddleware("ADMIN"), getAdminUserPresence);
dashboardRoutes.get("/pending-work", roleMiddleware("ADMIN"), getAdminPendingCounts);
dashboardRoutes.get("/monthly-trend", roleMiddleware("ADMIN"), getAdminMonthlyTrend);
dashboardRoutes.get("/recent-orders", roleMiddleware("ADMIN"), getAdminRecentOrders);
dashboardRoutes.get("/revenue", roleMiddleware("ADMIN"), getAdminRevenue);
dashboardRoutes.get("/revenue-insights", roleMiddleware("ADMIN"), getAdminRevenueInsights);
dashboardRoutes.get("/orders", roleMiddleware("ADMIN"), getAdminOrders);
dashboardRoutes.get("/providers", roleMiddleware("ADMIN"), getAdminProviders);
dashboardRoutes.get(
  "/earnings",
  roleMiddleware("PROVIDER"),
  approvedProviderMiddleware,
  getProviderEarnings,
);
dashboardRoutes.patch(
  "/provider/availability",
  roleMiddleware("PROVIDER"),
  approvedProviderMiddleware,
  updateProviderAvailability,
);

export default dashboardRoutes;
