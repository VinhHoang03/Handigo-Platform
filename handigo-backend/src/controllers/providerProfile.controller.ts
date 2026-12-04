import { NextFunction, Request, Response } from "express";
import { requireAuthenticatedUser } from "../middlewares/authContext";
import * as providerProfileService from "../services/providerProfile.service";
import { AppError } from "../utils/appError";
import {
  createCertificateSchema,
  featuredProviderQuerySchema,
  submitIdentitySchema,
  updateCertificateSchema,
  updateProviderProfileSchema,
} from "../validations/providerProfile.validator";

const getUserId = (req: Request) => requireAuthenticatedUser(req).id;

export const getMyIdentityNumber = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await providerProfileService.getMyProfileIdentityNumber(getUserId(req));
    return res.set("Cache-Control", "no-store").json({ success: true, data });
  } catch (error) {
    return next(error);
  }
};

export const getMyProfile = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const data = await providerProfileService.getMyProviderProfile(getUserId(req));
    return res.json({
      success: true,
      data,
      message: "Get provider profile successfully",
    });
  } catch (error) {
    return next(error);
  }
};

export const getFeaturedProviders = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const query = featuredProviderQuerySchema.parse(req.query);
    const data = await providerProfileService.getFeaturedProviders(query);
    return res.json({ success: true, data });
  } catch (error) {
    return next(error);
  }
};

export const getNearbyProviders = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const userId = getUserId(req);
    const serviceId = String(req.query.serviceId || "");
    const addressId = String(req.query.addressId || "");
    const scheduledAt = req.query.scheduledAt
      ? String(req.query.scheduledAt)
      : undefined;
    const orderId = req.query.orderId
      ? String(req.query.orderId)
      : undefined;

    if (!serviceId || (!addressId && !orderId)) {
      throw new AppError("Vui lòng chọn dịch vụ và địa chỉ.", 400);
    }

    let selectedOptions: unknown;
    if (req.query.selectedOptions) {
      try { selectedOptions = JSON.parse(String(req.query.selectedOptions)); }
      catch { throw new AppError("Tùy chọn dịch vụ không hợp lệ.", 400); }
    }
    const data = await providerProfileService.getNearbyProvidersForCustomer(
      userId,
      serviceId,
      addressId,
      scheduledAt,
      orderId,
      selectedOptions,
    );

    return res.json({ success: true, data });
  } catch (error) {
    return next(error);
  }
};

export const getPublicProviderProfile = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const data = await providerProfileService.getPublicProviderProfile(
      String(req.params.providerId || ""),
    );

    return res.json({ success: true, data });
  } catch (error) {
    return next(error);
  }
};

export const updateMyProfile = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const payload = updateProviderProfileSchema.parse(req.body);
    const data = await providerProfileService.updateMyProviderProfile(
      getUserId(req),
      payload,
    );

    return res.json({
      success: true,
      data,
      message: "Provider profile updated successfully",
    });
  } catch (error) {
    return next(error);
  }
};

export const submitIdentity = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const payload = submitIdentitySchema.parse(req.body);
    const data = await providerProfileService.submitMyIdentityDocument(
      getUserId(req),
      payload,
    );

    return res.status(201).json({
      success: true,
      data,
      message: "Identity document submitted successfully",
    });
  } catch (error) {
    return next(error);
  }
};

export const createCertificate = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const payload = createCertificateSchema.parse(req.body);
    const data = await providerProfileService.createMyCertificate(
      getUserId(req),
      payload,
    );

    return res.status(201).json({
      success: true,
      data,
      message: "Certificate created successfully",
    });
  } catch (error) {
    return next(error);
  }
};

export const updateCertificate = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const payload = updateCertificateSchema.parse(req.body);
    const data = await providerProfileService.updateMyCertificate(
      getUserId(req),
      String(req.params.certificateId),
      payload,
    );

    return res.json({
      success: true,
      data,
      message: "Certificate updated successfully",
    });
  } catch (error) {
    return next(error);
  }
};

export const deleteCertificate = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const data = await providerProfileService.deleteMyCertificate(
      getUserId(req),
      String(req.params.certificateId),
    );

    return res.json({
      success: true,
      data,
      message: "Certificate deleted successfully",
    });
  } catch (error) {
    return next(error);
  }
};
