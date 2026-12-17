import { Document, Schema, model, Types } from "mongoose";
import { baseFields, IBaseDocument, Money } from "./common";
import { installOrderHistory } from "../utils/orderHistory";

export type OrderStatusValue =
  | "created"
  | "accepted"
  | "in_progress"
  | "completed"
  | "cancelled";

export interface ISelectedOptionSnapshot {
  optionId: Types.ObjectId | null;
  name: string;
  optionType: string;
  price: Money;
  quantity?: number;
  subtotal?: Money;
}

export interface IOrderPricing {
  baseAmount?: Money;
  immediateFee?: Money;
  immediateProviderPercent?: number;
  bookingAmount: Money;
  platformCommissionRate: number;
  platformCommissionAmount: Money;
  providerEarningAmount: Money;
  promotionDiscountAmount: Money;
  voucherDiscountAmount: Money;
  totalPaidAmount: Money;
}

export interface IDiscountSnapshot {
  promotionId?: Types.ObjectId;
  voucherId?: Types.ObjectId;
  name?: string;
  code?: string;
  discountType: "fixed" | "percentage";
  discountValue: number;
  discountAmount: Money;
}

export interface IOrderCancellation {
  cancelledBy?: Types.ObjectId;
  cancelledByRole: "customer" | "provider" | "admin";
  reason: string;
  cancelledAt: Date;
  refundPolicy?: {
    policyVersion: string;
    refundRate: number;
    paidAmount: Money;
    refundAmount: Money;
    cancellationFee: Money;
    providerCompensation: Money;
    providerCompensationRate?: number;
    platformRetainedAmount: Money;
    hoursBeforeStart?: number | null;
    policyReason: string;
  } | null;
}

export interface IOrderConfirmation {
  customerConfirmedAt?: Date | null;
  providerConfirmedAt?: Date | null;
}

export interface IOrderReassignment {
  automatic?: boolean;
  status:
    | "awaiting_customer"
    | "matching"
    | "matched"
    | "declined"
    | "expired"
    | "failed";
  requestedByProviderId: Types.ObjectId;
  previousProviderIds: Types.ObjectId[];
  reason: string;
  requestedAt: Date;
  expiresAt: Date;
  respondedAt?: Date | null;
}

export interface IOrder extends Document, IBaseDocument {
  movementTracking?: {
    providerId: Types.ObjectId;
    latitude: number;
    longitude: number;
    lastSampleAt: Date;
    confirmationStartedAt?: Date | null;
    notifiedAt?: Date | null;
  } | null;
  arrival?: { providerId: Types.ObjectId; arrivedAt: Date; latitude: number; longitude: number } | null;
  customerNoShow?: {
    reportId: Types.ObjectId; status: "pending" | "approved" | "rejected";
    reportedAt: Date; reviewedAt?: Date | null; compensationAmount: Money;
    evidenceIds?: Types.ObjectId[]; customerRepliedAt?: Date | null;
  } | null;
  promotionUsedAt?: Date | null;
  promotionReleasedAt?: Date | null;
  statusVersion: number;
  workConfirmation?: { nextAt: Date; expiresAt?: Date | null } | null;
  addressSnapshot?: {
    recipientName?: string; recipientPhone?: string; fullAddress: string;
    province: string; ward: string; note?: string | null;
    latitude?: number; longitude?: number;
  } | null;
  overdueReview?: {
    escalatedAt?: Date | null;
  } | null;
  schedule?: {
    durationMinutes: number;
    bufferMinutes: number;
    travelMinutes: number;
    expectedStartAt?: Date | null;
    expectedEndAt?: Date | null;
  } | null;
  orderCode: string;
  customerId: Types.ObjectId;
  providerId?: Types.ObjectId | null;
  preferredProviderId?: Types.ObjectId | null;
  serviceId: Types.ObjectId;
  servicePackageId?: Types.ObjectId | null;
  selectedOptionIds: Types.ObjectId[];
  selectedOptionsSnapshot: ISelectedOptionSnapshot[];
  addressId: Types.ObjectId | null;
  // Giữ kiểu dữ liệu lịch sử; API và service tạo đơn chỉ nhận normal/scheduled.
  orderType: "normal" | "urgent" | "scheduled" | "recurring";
  scheduledAt?: Date | null;
  bookingStatus:
    | "not_required"
    | "awaiting_provider"
    | "awaiting_payment"
    | "reserved"
    | "confirmed"
    | "rejected"
    | "expired";
  paymentDueAt?: Date | null;
  recurringGroupId?: Types.ObjectId | null;
  recurrenceUnit?: "weekly" | "monthly" | null;
  occurrenceNumber?: number | null;
  totalOccurrences?: number | null;
  status: OrderStatusValue;
  paymentMethod: "wallet" | "bank" | "cash";
  paymentStatus: "unpaid" | "partially_paid" | "paid" | "refunded";
  inspectionRequired: boolean;
  depositAmount: Money;
  depositPaidAt?: Date | null;
  readyForMatching: boolean;
  matchingSearch?: {
    initialRadiusKm: number;
    expandedRadiusKm: number;
    expandsAt: Date;
    expiresAt: Date;
  } | null;
  matchingStartedAt?: Date | null;
  platformFeeChargedAt?: Date | null;
  hasAdditionalQuotation: boolean;
  currentQuotationId?: Types.ObjectId | null;
  problemDescription?: string | null;
  customerAttachments?: string[];
  completionEvidenceImages?: string[];
  completionNote?: string | null;
  pricing: IOrderPricing;
  promotionSnapshot?: IDiscountSnapshot | null;
  voucherSnapshot?: IDiscountSnapshot | null;
  voucherUsedAt?: Date | null;
  cancellation?: IOrderCancellation | null;
  reassignment?: IOrderReassignment | null;
  confirmation: IOrderConfirmation;
}

const SelectedOptionSnapshotSchema = new Schema<ISelectedOptionSnapshot>(
  {
    optionId: {
      type: Schema.Types.ObjectId,
      ref: "ServiceOption",
      default: null,
    },
    name: { type: String, required: true },
    optionType: { type: String, required: true },
    price: { type: Number, required: true, min: 0 },
    quantity: { type: Number, required: true, min: 1, default: 1 },
    subtotal: { type: Number, min: 0 },
  },
  { _id: false },
);

const OrderPricingSchema = new Schema<IOrderPricing>(
  {
    baseAmount: { type: Number, min: 0 },
    immediateFee: { type: Number, min: 0 },
    immediateProviderPercent: { type: Number, min: 0, max: 100 },
    bookingAmount: { type: Number, required: true, min: 0 },
    platformCommissionRate: { type: Number, required: true, min: 0 },
    platformCommissionAmount: { type: Number, required: true, min: 0 },
    providerEarningAmount: { type: Number, required: true, min: 0 },
    promotionDiscountAmount: { type: Number, default: 0, min: 0 },
    voucherDiscountAmount: { type: Number, default: 0, min: 0 },
    totalPaidAmount: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const DiscountSnapshotSchema = new Schema<IDiscountSnapshot>(
  {
    promotionId: { type: Schema.Types.ObjectId, ref: "Promotion" },
    voucherId: { type: Schema.Types.ObjectId, ref: "Voucher" },
    name: String,
    code: String,
    discountType: {
      type: String,
      enum: ["fixed", "percentage"],
      required: true,
    },
    discountValue: { type: Number, required: true, min: 0 },
    discountAmount: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const OrderSchema = new Schema<IOrder>(
  {
    movementTracking: { type: new Schema({
      providerId: { type: Schema.Types.ObjectId, ref: "Provider", required: true },
      latitude: { type: Number, required: true, min: -90, max: 90 },
      longitude: { type: Number, required: true, min: -180, max: 180 },
      lastSampleAt: { type: Date, required: true },
      confirmationStartedAt: { type: Date, default: null },
      notifiedAt: { type: Date, default: null },
    }, { _id: false }), default: null, select: false },
    arrival: { type: new Schema({
      providerId: { type: Schema.Types.ObjectId, ref: "Provider", required: true },
      arrivedAt: { type: Date, required: true },
      latitude: { type: Number, required: true, min: -90, max: 90 },
      longitude: { type: Number, required: true, min: -180, max: 180 },
    }, { _id: false }), default: null },
    customerNoShow: { type: new Schema({
      reportId: { type: Schema.Types.ObjectId, ref: "Report", required: true },
      status: { type: String, enum: ["pending", "approved", "rejected"], required: true },
      reportedAt: { type: Date, required: true },
      reviewedAt: { type: Date, default: null },
      compensationAmount: { type: Number, required: true, min: 0 },
      evidenceIds: { type: [{ type: Schema.Types.ObjectId, ref: "CustomerNoShowEvidence" }], default: [] },
      customerRepliedAt: { type: Date, default: null },
    }, { _id: false }), default: null },
    statusVersion: { type: Number, default: 0, min: 0 },
    workConfirmation: { type: new Schema({
      nextAt: { type: Date, required: true },
      expiresAt: { type: Date, default: null },
    }, { _id: false }), default: null },
    overdueReview: { type: new Schema({ escalatedAt: { type: Date, default: null } }, { _id: false }), default: null },
    schedule: { type: new Schema({
      durationMinutes: { type: Number, required: true, min: 1 },
      bufferMinutes: { type: Number, required: true, min: 0 },
      travelMinutes: { type: Number, required: true, min: 0 },
      expectedStartAt: { type: Date, default: null },
      expectedEndAt: { type: Date, default: null },
    }, { _id: false }), default: null },
    orderCode: { type: String, required: true, unique: true, trim: true },
    customerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    providerId: { type: Schema.Types.ObjectId, ref: "Provider", default: null },
    preferredProviderId: {
      type: Schema.Types.ObjectId,
      ref: "Provider",
      default: null,
    },
    serviceId: { type: Schema.Types.ObjectId, ref: "Service", required: true },
    servicePackageId: {
      type: Schema.Types.ObjectId,
      ref: "ServicePackage",
      default: null,
    },
    selectedOptionIds: [{ type: Schema.Types.ObjectId, ref: "ServiceOption" }],
    selectedOptionsSnapshot: {
      type: [SelectedOptionSnapshotSchema],
      default: [],
    },
    addressId: { type: Schema.Types.ObjectId, ref: "Address", default: null,
      required: function (this: IOrder) { return !this.addressSnapshot; } },
    addressSnapshot: { type: new Schema({
      recipientName: String, recipientPhone: String, fullAddress: { type: String, required: true },
      province: { type: String, required: true }, ward: { type: String, required: true },
      note: { type: String, default: null },
      latitude: Number, longitude: Number,
    }, { _id: false }), default: null },
    orderType: {
      type: String,
      enum: ["normal", "urgent", "scheduled", "recurring"],
      default: "normal",
    },
    scheduledAt: { type: Date, default: null },
    bookingStatus: {
      type: String,
      enum: [
        "not_required",
        "awaiting_provider",
        "awaiting_payment",
        "reserved",
        "confirmed",
        "rejected",
        "expired",
      ],
      default: "not_required",
    },
    paymentDueAt: { type: Date, default: null },
    recurringGroupId: { type: Schema.Types.ObjectId, default: null },
    recurrenceUnit: {
      type: String,
      enum: ["weekly", "monthly", null],
      default: null,
    },
    occurrenceNumber: { type: Number, min: 1, default: null },
    totalOccurrences: { type: Number, min: 1, max: 12, default: null },
    status: {
      type: String,
      enum: ["created", "accepted", "in_progress", "completed", "cancelled"],
      default: "created",
    },
    paymentMethod: {
      type: String,
      enum: ["wallet", "bank", "cash"],
      required: true,
    },
    paymentStatus: {
      type: String,
      enum: ["unpaid", "partially_paid", "paid", "refunded"],
      default: "unpaid",
    },
    inspectionRequired: { type: Boolean, default: false },
    depositAmount: { type: Number, default: 0, min: 0 },
    depositPaidAt: { type: Date, default: null },
    readyForMatching: { type: Boolean, default: false },
    matchingStartedAt: { type: Date, default: null },
    matchingSearch: {
      type: new Schema({
        initialRadiusKm: { type: Number, required: true, min: 0.1 },
        expandedRadiusKm: { type: Number, required: true, min: 0.1 },
        expandsAt: { type: Date, required: true },
        expiresAt: { type: Date, required: true },
      }, { _id: false }),
      default: null,
    },
    platformFeeChargedAt: { type: Date, default: null },
    hasAdditionalQuotation: { type: Boolean, default: false },
    currentQuotationId: {
      type: Schema.Types.ObjectId,
      ref: "RepairQuotation",
      default: null,
    },
    problemDescription: { type: String, default: null, trim: true },
    customerAttachments: { type: [String], default: [] },
    completionEvidenceImages: { type: [String], default: [] },
    completionNote: { type: String, default: null, trim: true },
    pricing: { type: OrderPricingSchema, required: true },
    promotionSnapshot: { type: DiscountSnapshotSchema, default: null },
    promotionUsedAt: { type: Date, default: null },
    promotionReleasedAt: { type: Date, default: null },
    voucherSnapshot: { type: DiscountSnapshotSchema, default: null },
    voucherUsedAt: { type: Date, default: null },
    cancellation: {
      type: new Schema<IOrderCancellation>(
        {
          cancelledBy: {
            type: Schema.Types.ObjectId,
            ref: "User",
            // Hủy tự động dùng vai trò admin và không có người thao tác.
            required: function (this: IOrderCancellation) {
              return this.cancelledByRole !== "admin";
            },
          },
          cancelledByRole: {
            type: String,
            enum: ["customer", "provider", "admin"],
            required: true,
          },
          reason: { type: String, required: true },
          cancelledAt: { type: Date, required: true },
          refundPolicy: {
            type: new Schema(
              {
                policyVersion: { type: String, required: true },
                refundRate: { type: Number, required: true, min: 0, max: 100 },
                paidAmount: { type: Number, required: true, min: 0 },
                refundAmount: { type: Number, required: true, min: 0 },
                cancellationFee: { type: Number, required: true, min: 0 },
                providerCompensation: { type: Number, required: true, min: 0 },
                providerCompensationRate: { type: Number, min: 0, max: 100 },
                platformRetainedAmount: { type: Number, required: true, min: 0 },
                hoursBeforeStart: { type: Number, default: null },
                policyReason: { type: String, required: true },
              },
              { _id: false },
            ),
            default: null,
          },
        },
        { _id: false },
      ),
      default: null,
    },
    reassignment: {
      type: new Schema<IOrderReassignment>(
        {
          automatic: { type: Boolean },
          status: {
            type: String,
            enum: [
              "awaiting_customer",
              "matching",
              "matched",
              "declined",
              "expired",
              "failed",
            ],
            required: true,
          },
          requestedByProviderId: {
            type: Schema.Types.ObjectId,
            ref: "Provider",
            required: true,
          },
          previousProviderIds: [
            { type: Schema.Types.ObjectId, ref: "Provider" },
          ],
          reason: { type: String, required: true, trim: true },
          requestedAt: { type: Date, required: true },
          expiresAt: { type: Date, required: true },
          respondedAt: { type: Date, default: null },
        },
        { _id: false },
      ),
      default: null,
    },
    confirmation: {
      customerConfirmedAt: { type: Date, default: null },
      providerConfirmedAt: { type: Date, default: null },
    },
    ...baseFields,
  },
  { timestamps: true },
);

OrderSchema.index({ customerId: 1, createdAt: -1 });
OrderSchema.index({ providerId: 1, createdAt: -1 });
OrderSchema.index({ status: 1 });
OrderSchema.index({
  readyForMatching: 1,
  status: 1,
  matchingStartedAt: 1,
  scheduledAt: 1,
});
OrderSchema.index({ providerId: 1, scheduledAt: 1, status: 1 });
OrderSchema.index({ providerId: 1, status: 1, isDeleted: 1 });
OrderSchema.index({ bookingStatus: 1, paymentDueAt: 1 });
OrderSchema.index({ recurringGroupId: 1, occurrenceNumber: 1 });
OrderSchema.index({ "reassignment.status": 1, "reassignment.expiresAt": 1 });
OrderSchema.index({ "reassignment.previousProviderIds": 1, "reassignment.requestedAt": -1 });

installOrderHistory(OrderSchema);
export const Order = model<IOrder>("Order", OrderSchema, "orders");
