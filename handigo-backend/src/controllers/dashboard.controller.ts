import { NextFunction, Request, Response } from "express";
import { requireRequestUser } from "../middlewares/authContext";
import * as dashboardService from "../services/dashboard.service";
import { loadCustomerDashboard } from "../services/customerDashboard.service";
import * as adminDashboardService from "../services/adminDashboard.service";
import { adminDashboardQuerySchema } from "../validations/adminDashboard.validator";
import { getAdminMonthlyTrend as loadAdminMonthlyTrend } from "../services/adminMonthlyTrend.service";
import { getAdminRecentOrders as loadAdminRecentOrders } from "../services/adminRecentOrders.service";
import { getAdminRevenueInsights as loadRevenueInsights } from "../services/adminRevenueInsights.service";
import { AppError } from "../utils/appError";
import {
  dashboardQuerySchema,
  adminRecentOrdersQuerySchema,
  adminOperationsQuerySchema,
  providerAvailabilitySchema,
  providerDashboardQuerySchema,
} from "../validations/dashboard.validator";

export const getCustomerDashboard = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await loadCustomerDashboard(requireRequestUser(req).id);
    return res.json({ success: true, data });
  } catch (error) {
    return next(error);
  }
};

export const getAdminInsights = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await adminDashboardService.getAdminInsights(adminDashboardQuerySchema.parse(req.query));
    return res.json({ success: true, data, message: "Đã tải thông tin vận hành quản trị" });
  } catch (error) { return next(error); }
};

export const getAdminRevenueInsights = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await loadRevenueInsights(adminDashboardQuerySchema.parse(req.query));
    return res.json({ success: true, data, message: "Đã tải doanh thu dịch vụ và dòng tiền theo kênh." });
  } catch (error) { return next(error); }
};

export const getAdminMonthlyTrend = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await loadAdminMonthlyTrend(adminDashboardQuerySchema.parse(req.query));
    return res.json({ success: true, data, message: "Đã tải số đơn và doanh thu theo tháng." });
  } catch (error) { return next(error); }
};

export const getAdminRecentOrders = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const query = adminRecentOrdersQuerySchema.parse(req.query);
    const data = await loadAdminRecentOrders(query);
    return res.json({ success: true, data, message: "Đã tải đơn hàng mới tạo gần đây." });
  } catch (error) { return next(error); }
};

export const getAdminUserPresence = async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await adminDashboardService.getAdminUserPresence();
    return res.json({ success: true, data, message: "Đã tải thống kê người dùng" });
  } catch (error) { return next(error); }
};

export const getAdminPendingCounts = async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await adminDashboardService.getAdminPendingCounts();
    return res.json({ success: true, data, message: "Đã tải số việc đang chờ xử lý" });
  } catch (error) { return next(error); }
};

export const getAdminOverview = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const query = adminOperationsQuerySchema.parse(req.query);
    const data = await dashboardService.getAdminOverview(query);

    return res.json({ success: true, data, message: "Get admin dashboard overview successfully" });
  } catch (error) {
    return next(error);
  }
};

export const getDashboardOverview = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const user = requireRequestUser(req);
    const query = user.role === "PROVIDER" ? providerDashboardQuerySchema.parse(req.query) : user.role === "ADMIN" ? adminOperationsQuerySchema.parse(req.query) : dashboardQuerySchema.parse(req.query);

    if (user.role === "ADMIN") {
      const data = await dashboardService.getAdminOverview(query);
      return res.json({ success: true, data, message: "Get admin dashboard overview successfully" });
    }

    if (user.role === "PROVIDER") {
      const data = await dashboardService.getProviderOverview(user, query);
      return res.json({ success: true, data, message: "Get provider dashboard overview successfully" });
    }

    throw new AppError("Bạn không có quyền truy cập chức năng này", 403);
  } catch (error) {
    return next(error);
  }
};

export const getAdminRevenue = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const query = adminOperationsQuerySchema.parse(req.query);
    const data = await dashboardService.getAdminRevenue(query);

    return res.json({ success: true, data, message: "Get admin revenue dashboard successfully" });
  } catch (error) {
    return next(error);
  }
};

export const getAdminOrders = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const query = adminOperationsQuerySchema.parse(req.query);
    const data = await dashboardService.getAdminOrders(query);

    return res.json({ success: true, data, message: "Get admin order dashboard successfully" });
  } catch (error) {
    return next(error);
  }
};

export const getAdminProviders = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const query = adminOperationsQuerySchema.parse(req.query);
    const data = await dashboardService.getAdminProviders(query);

    return res.json({ success: true, data, message: "Get admin provider dashboard successfully" });
  } catch (error) {
    return next(error);
  }
};

export const getProviderOverview = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const query = providerDashboardQuerySchema.parse(req.query);
    const data = await dashboardService.getProviderOverview(requireRequestUser(req), query);

    return res.json({ success: true, data, message: "Get provider dashboard overview successfully" });
  } catch (error) {
    return next(error);
  }
};

export const getProviderEarnings = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const query = providerDashboardQuerySchema.parse(req.query);
    const data = await dashboardService.getProviderEarnings(requireRequestUser(req), query);

    return res.json({ success: true, data, message: "Get provider earning dashboard successfully" });
  } catch (error) {
    return next(error);
  }
};

export const updateProviderAvailability = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const payload = providerAvailabilitySchema.parse(req.body);
    const data = await dashboardService.updateProviderAvailability(
      requireRequestUser(req),
      payload.availabilityStatus,
    );

    return res.json({ success: true, data, message: "Provider availability updated successfully" });
  } catch (error) {
    return next(error);
  }
};
