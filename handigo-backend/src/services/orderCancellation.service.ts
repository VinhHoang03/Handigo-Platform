import mongoose, { ClientSession, Types } from "mongoose";
import { randomUUID } from "crypto";
import type { Payout } from "@payos/node";
import { payos, payoutPayos } from "../configs/payos.config";
import { Order, IOrder } from "../models/order.model";
import { OrderAssignment } from "../models/orderAssignment.model";
import { OrderStatus } from "../models/orderStatus.model";
import { Payment, IPayment } from "../models/payment.model";
import { Promotion } from "../models/promotion.model";
import { Voucher } from "../models/voucher.model";
import { updateStoredVoucher } from "./voucherStore.service";
import { releaseVoucherReservation } from "./voucher.service";
import { releaseOrderPromotion } from "./promotion.service";
import { VoucherUsage } from "../models/voucherUsage.model";
import { Provider } from "../models/provider.model";
import { Wallet } from "../models/wallet.model";
import { WalletTransaction } from "../models/walletTransaction.model";
import { Refund, IRefund } from "../models/refund.model";
import { RepairQuotation } from "../models/repairQuotation.model";
import User from "../models/user.model";
import { AppError } from "../utils/appError";
import { ActionPreconditionError } from "../utils/actionPreconditionError";
import { createLogger } from "../utils/logger";
import { buildTransactionCode, withTransactionRetry } from "../utils/transaction";
import { createNotificationRecord } from "./notification.service";
import { emitToUser } from "../sockets/socketServer";
import {
  calculateRefundPolicy,
  CUSTOMER_CANCELLATION_POLICY_VERSION,
  QUOTATION_DEPOSIT_POLICY_VERSION,
  PROVIDER_ARRIVAL_CANCELLATION_POLICY_VERSION,
  PROVIDER_ARRIVAL_CANCELLATION_SUPPORT,
  hasProviderArrived,
  isQuotationDeclinedReason,
  type RefundPolicyResult,
} from "./refundPolicy.service";
import { getRefundRetryDecision } from "./refundProcessing";
import { getOrderOperationPolicy, getRefundPolicy } from "./systemConfig.service";
import { settleCustomerNoShow, CustomerNoShowReview } from "./customerNoShowSettlement.service";

type CancellationRole = "customer" | "provider" | "admin";
type SystemCancellationType = "payment_timeout" | "provider_unavailable" | "provider_late" | "work_confirmation_timeout" | "reassignment_timeout";

export interface CancellationExpectation {
  paidAmount: number;
  refundAmount: number;
  cancellationFee: number;
  providerCompensation?: number;
}

interface CancelOrderInput {
  customerNoShowReview?: CustomerNoShowReview;
  confirmedExpectation?: CancellationExpectation;
  quotationRejection?: { quotationId: string; revision: number; reason?: string };
  orderId: string;
  actorId?: string;
  role: CancellationRole;
  reason: string;
  system?: boolean;
  systemCancellationType?: SystemCancellationType;
  expectedUpdatedAt?: Date;
}

interface WalletRefundResult {
  paymentId: Types.ObjectId;
  amount: number;
}

interface LegacyRefundMetadata {
  status?: string;
  amount?: number;
  referenceId?: string;
  channel?: string;
  destination?: string;
  payoutId?: string;
  approvalState?: string;
  retryCount?: number;
  nextRetryAt?: Date;
  completedAt?: Date;
}

export interface CancellationPreview extends Omit<RefundPolicyResult, "providerCompensationRate"> {
  orderId: string;
  orderCode: string;
  scheduledAt: Date | null;
}

const CANCELLABLE_STATUSES = ["created", "accepted"] as const;
const REFUND_RECONCILIATION_INTERVAL_MS = 30_000;
const REFUND_LEASE_MS = 60_000;
const REFUND_PENDING_RECHECK_MS = 30_000;
const REFUND_WORKER_ID = randomUUID();
const PAYOS_SOURCE_ACCOUNT_UNAVAILABLE_MESSAGE =
  "Chưa xác định được tài khoản nguồn để hoàn tiền PayOS";
const cancellationLogger = createLogger("OrderCancellationService");
let refundMonitor: NodeJS.Timeout | null = null;

const assertObjectId = (id: string, fieldName: string) => {
  if (!Types.ObjectId.isValid(id)) {
    throw new AppError(fieldName + " không hợp lệ", 400);
  }
};

const assertCancellationAccess = async (
  order: IOrder,
  input: CancelOrderInput,
  session: ClientSession,
) => {
  if (input.system || input.role === "admin") {
    return;
  }

  if (!input.actorId) {
    throw new AppError("Không xác định được người thực hiện hủy đơn", 401);
  }

  if (
    input.role === "customer" &&
    order.customerId.toString() !== input.actorId
  ) {
    throw new AppError("Bạn không có quyền hủy đơn hàng này.", 403);
  }

  if (input.role === "provider") {
    const provider = await Provider.findOne({
      userId: input.actorId,
      isDeleted: false,
    })
      .select("_id")
      .session(session);

    if (
      !provider ||
      !order.providerId ||
      order.providerId.toString() !== provider._id.toString()
    ) {
      throw new AppError("Bạn không có quyền hủy đơn hàng này.", 403);
    }
  }
};

const getPaidPaymentAmount = (payment: IPayment) => {
  const actualAmountPaid = Number(
    (payment.metadata as Record<string, unknown> | null)?.actualAmountPaid,
  );
  return Math.max(
    0,
    Math.round(
      Number.isFinite(actualAmountPaid) && actualAmountPaid > 0
        ? actualAmountPaid
        : payment.amount,
    ),
  );
};

const mergePaymentMetadata = (
  payment: IPayment,
  patch: Record<string, unknown>,
) => ({
  ...((payment.metadata as Record<string, unknown> | null) || {}),
  ...patch,
});

const getPaidOrderAmount = async (
  orderId: Types.ObjectId | string,
  session?: ClientSession,
) => {
  const payments = await Payment.find({ orderId, status: "paid" }).session(
    session || null,
  );
  return payments.reduce((sum, payment) => sum + getPaidPaymentAmount(payment), 0);
};

export const getCustomerCancellationDeadline = async (
  order: { _id: Types.ObjectId; status: string; providerId?: unknown },
  session?: ClientSession,
  history?: Array<{ status: string; createdAt: Date }>,
  cancellationMinutes?: number,
): Promise<Date | null> => {
  if (order.status !== "accepted" || !order.providerId) return null;
  const windowMinutes = cancellationMinutes ?? (await getOrderOperationPolicy(session)).customerCancellationMinutes;
  const accepted = history
    ? [...history].reverse().find((event) => event.status === "accepted")
    : await OrderStatus.findOne({ orderId: order._id, status: "accepted", isDeleted: false })
      .sort({ createdAt: -1, _id: -1 }).select("createdAt").session(session ?? null).lean();
  let acceptedAt = accepted?.createdAt;
  if (!acceptedAt) {
    // Tương thích đơn cũ chưa có lịch sử trạng thái; không dùng updatedAt để tính thời hạn.
    const assignment = await OrderAssignment.findOne({
      orderId: order._id, providerId: order.providerId, status: "accepted", isDeleted: false,
    }).sort({ respondedAt: -1 }).select("respondedAt").session(session ?? null).lean();
    acceptedAt = assignment?.respondedAt ?? undefined;
  }
  return acceptedAt && Number.isFinite(acceptedAt.getTime())
    ? new Date(acceptedAt.getTime() + windowMinutes * 60_000) : null;
};

const calculateOrderRefundPolicy = async (
  order: IOrder,
  role: CancellationRole,
  paidAmount: number,
  now = new Date(),
  session?: ClientSession,
  cancellationReason?: string,
) => {
  const providerArrived = role === "provider" && hasProviderArrived(order);
  const quotationDeclined = role === "provider" && isQuotationDeclinedReason(cancellationReason);
  const hasRepairQuotation = Boolean(order.currentQuotationId);
  const customerCancellationMinutes = role === "customer" ? (await getOrderOperationPolicy(session)).customerCancellationMinutes : undefined;
  const deadline = role === "customer" ? await getCustomerCancellationDeadline(order, session, undefined, customerCancellationMinutes) : null;
  if (quotationDeclined && (!providerArrived || !order.inspectionRequired || order.status !== "accepted")) {
    throw new AppError("Chỉ được hủy do khách không đồng ý báo giá khi thợ đã đến nơi, đơn sửa chữa chưa bắt đầu thực hiện.", 409);
  }
  if (providerArrived && !quotationDeclined && order.status === "accepted"
    && (order.inspectionRequired || order.paymentMethod !== "cash") && paidAmount < PROVIDER_ARRIVAL_CANCELLATION_SUPPORT) {
    throw new AppError("Chưa xác nhận đủ khoản thanh toán hoặc tiền cọc để quyết toán hủy sau khi đến nơi. Vui lòng đối soát thanh toán trước.", 409);
  }
  const deposits = (!providerArrived || quotationDeclined) && role === "provider" && order.inspectionRequired && order.status === "accepted"
    ? await Payment.find({ orderId: order._id, paymentType: "inspection_deposit", status: "paid", isDeleted: false }).session(session || null)
    : [];
  const policy = role === "customer" || order.inspectionRequired || providerArrived ? undefined : await getRefundPolicy(session);
  return calculateRefundPolicy({
    role,
    orderType: order.orderType,
    orderStatus: order.status,
    scheduledAt: order.scheduledAt,
    hasAssignedProvider: Boolean(order.providerId),
    paidAmount,
    now,
    hasRepairQuotation,
    inspectionRequired: order.inspectionRequired,
    cancellationReason,
    providerArrived: hasProviderArrived(order),
    paidInspectionDeposit: deposits.reduce((sum, payment) => sum + getPaidPaymentAmount(payment), 0),
    providerAcceptedAt: deadline ? new Date(deadline.getTime() - customerCancellationMinutes! * 60_000) : null,
    customerCancellationMinutes,
  }, policy);
};

const isQuotationDepositPolicy = (order: IOrder) =>
  order.cancellation?.refundPolicy?.policyVersion === QUOTATION_DEPOSIT_POLICY_VERSION;

const isArrivalCancellationPolicy = (order: IOrder) =>
  order.cancellation?.refundPolicy?.policyVersion === PROVIDER_ARRIVAL_CANCELLATION_POLICY_VERSION;

const shouldRefundQrToWallet = (order: IOrder) =>
  isArrivalCancellationPolicy(order)
  || (order.reassignment?.automatic && order.reassignment.status === "failed")
  || (order.cancellation?.cancelledByRole === "customer"
    && order.cancellation.refundPolicy?.policyVersion === CUSTOMER_CANCELLATION_POLICY_VERSION);

const hasPayosPayoutAttempt = (refund?: { payoutId?: string | null; channel?: string | null; destination?: string | null } | null) =>
  Boolean(refund?.payoutId || refund?.channel === "payos_payout" || refund?.destination === "source_account");

// Lưu tỷ lệ theo lần hủy để cấu hình mới không đổi các khoản đang xử lý.
const getStoredCompensationRate = (order: IOrder) => {
  if (isQuotationDepositPolicy(order) || isArrivalCancellationPolicy(order)) return 1;
  const rate = order.cancellation?.refundPolicy?.providerCompensationRate;
  return typeof rate === "number" && Number.isFinite(rate) ? Math.min(100, Math.max(0, rate)) / 100 : 0.8;
};

const getStoredRefundRate = (order: IOrder) => {
  const rate = Number(order.cancellation?.refundPolicy?.refundRate);
  return Number.isFinite(rate) ? Math.min(100, Math.max(0, rate)) : 100;
};

const getPaymentRefundAmount = (order: IOrder, payment: IPayment) =>
  isArrivalCancellationPolicy(order)
    ? Math.max(0, getPaidPaymentAmount(payment) - Number(payment.metadata?.arrivalCancellationFee ?? 0))
    : isQuotationDepositPolicy(order)
    ? payment.paymentType === "inspection_deposit" ? 0 : getPaidPaymentAmount(payment)
    : Math.round((getPaidPaymentAmount(payment) * getStoredRefundRate(order)) / 100);

const buildRefundMetadata = (
  order: IOrder,
  amount: number,
  status: string,
  extra: Record<string, unknown> = {},
) => ({
  policyVersion:
    order.cancellation?.refundPolicy?.policyVersion || "LEGACY_FULL_REFUND",
  rate: getStoredRefundRate(order),
  amount,
  status,
  ...extra,
});

export const getCancellationPreview = async (input: {
  orderId: string;
  actorId?: string;
  role: CancellationRole;
}): Promise<CancellationPreview> => {
  assertObjectId(input.orderId, "ID đơn hàng");
  if (input.actorId) assertObjectId(input.actorId, "ID người thực hiện");

  const session = await mongoose.startSession();
  try {
    const order = await Order.findOne({
      _id: input.orderId,
      isDeleted: false,
    }).session(session);
    if (!order) throw new AppError("Đơn hàng không tồn tại.", 404);

    await assertCancellationAccess(order, { ...input, reason: "Xem trước" }, session);
    const paidAmount = await getPaidOrderAmount(order._id as Types.ObjectId, session);
    const policy = await calculateOrderRefundPolicy(order, input.role, paidAmount, new Date(), session);
    const { providerCompensationRate: _providerCompensationRate, ...preview } = policy;

    return {
      orderId: order._id.toString(),
      orderCode: order.orderCode,
      scheduledAt: order.scheduledAt || null,
      ...preview,
    };
  } finally {
    await session.endSession();
  }
};

// Phân bổ đúng một khoản 5.000đ cho cả đơn, không làm tròn theo tỷ lệ từng giao dịch.
// Chạy sau khi đã giành quyền hủy đơn, cùng transaction hoàn tiền và cộng ví.
const prepareArrivalCancellationSettlement = async (order: IOrder, session: ClientSession) => {
  if (!isArrivalCancellationPolicy(order)) return;
  const payments = await Payment.find({ orderId: order._id, method: { $in: ["wallet", "payos"] },
    status: "paid", isDeleted: false }).sort({ _id: 1 }).session(session);
  let remainingFee = order.cancellation!.refundPolicy!.cancellationFee;
  for (const payment of payments) {
    const fee = Math.min(remainingFee, getPaidPaymentAmount(payment));
    await Payment.updateOne({ _id: payment._id, status: "paid", isDeleted: false },
      { $set: { metadata: mergePaymentMetadata(payment, { arrivalCancellationFee: fee }) } },
      { session, runValidators: true });
    remainingFee -= fee;
  }
  if (remainingFee > 0) throw new AppError("Khoản thanh toán đã thay đổi, chưa thể quyết toán hủy đơn.", 409);

  const platformSupport = PROVIDER_ARRIVAL_CANCELLATION_SUPPORT - order.cancellation!.refundPolicy!.cancellationFee;
  if (platformSupport <= 0) return;
  const provider = await Provider.findOne({ _id: order.providerId, isDeleted: false }).select("userId").session(session);
  if (!provider) throw new AppError("Không tìm thấy thợ để cộng tiền hỗ trợ.", 409);
  const wallet = await Wallet.findOneAndUpdate({ userId: provider.userId, isDeleted: false }, {
    $inc: { balance: platformSupport }, $setOnInsert: { pendingBalance: 0, currency: "VND" },
  }, { returnDocument: "after", session, upsert: true, runValidators: true });
  if (!wallet) throw new AppError("Không thể cộng tiền hỗ trợ vào ví thợ.", 500);
  await WalletTransaction.create([{
    walletId: wallet._id, userId: provider.userId, relatedOrderId: order._id,
    type: "adjustment", direction: "in", amount: platformSupport, balanceAfter: wallet.balance,
    status: "success", transactionCode: `ARRIVAL_CANCEL_${order._id}`,
    description: `Handigo hỗ trợ thợ hủy sau khi đến nơi - đơn ${order.orderCode}`,
    metadata: { source: "provider_arrival_cancellation", fundedBy: "platform",
      policyVersion: PROVIDER_ARRIVAL_CANCELLATION_POLICY_VERSION },
  }], { session });
};

const refundWalletPayments = async (
  order: IOrder,
  reason: string,
  session: ClientSession,
  refundSystemCancellation = false,
) => {
  const refunded: WalletRefundResult[] = [];
  const refundQrToWallet = refundSystemCancellation || shouldRefundQrToWallet(order);
  const payments = await Payment.find({
    orderId: order._id,
    method: refundQrToWallet ? { $in: ["wallet", "payos"] } : "wallet",
    status: "paid",
  }).session(session);

  for (const payment of payments) {
    const refundAmount = getPaymentRefundAmount(order, payment);
    if (isQuotationDepositPolicy(order) && refundAmount === 0) continue;
    if (payment.method === "payos") {
      const previousRefund = await Refund.findOne({ paymentId: payment._id }).session(session);
      const metadata = (payment.metadata as { refund?: LegacyRefundMetadata } | null)?.refund;
      // Lệnh chi cũ phải đối soát qua worker, không cộng ví thêm trong giao dịch hủy.
      if (hasPayosPayoutAttempt(previousRefund) || hasPayosPayoutAttempt(metadata)) {
        if (isArrivalCancellationPolicy(order)) throw new AppError("Khoản hoàn QR đang được đối soát, chưa thể quyết toán hủy sau khi đến nơi.", 409);
        continue;
      }
    }
    const existingRefund = await WalletTransaction.findOne({
      relatedPaymentId: payment._id,
      type: "refund",
      status: "success",
    }).session(session);

    if (existingRefund) {
      await Payment.updateOne(
        { _id: payment._id, status: "paid" },
        {
          $set: {
            status: "refunded",
            refundedAt: existingRefund.createdAt,
            refundReason: reason,
          },
        },
        { session },
      );
      continue;
    }

    const refundMetadata = buildRefundMetadata(
      order,
      refundAmount,
      "succeeded",
      { completedAt: new Date(), sourceMethod: payment.method,
        ...(refundQrToWallet ? { channel: "handigo_wallet", destination: "handigo_wallet" } : {}) },
    );

    const claimedPayment = await Payment.findOneAndUpdate(
      { _id: payment._id, status: "paid" },
      {
        $set: {
          status: "refunded",
          refundedAt: new Date(),
          refundReason: reason,
          metadata: mergePaymentMetadata(payment, { refund: refundMetadata }),
        },
      },
      { returnDocument: "after", session, runValidators: true },
    );

    if (!claimedPayment) {
      continue;
    }

    if (refundAmount === 0) {
      continue;
    }

    const wallet = await Wallet.findOneAndUpdate(
      { userId: payment.customerId, isDeleted: false },
      { $inc: { balance: refundAmount } },
      { returnDocument: "after", session, runValidators: true, upsert: payment.method === "payos" },
    );

    if (!wallet) {
      throw new AppError("Không tìm thấy ví khách hàng để hoàn tiền", 500);
    }

    await WalletTransaction.create(
      [
        {
          walletId: wallet._id,
          userId: payment.customerId,
          relatedOrderId: order._id,
          relatedPaymentId: payment._id,
          type: "refund",
          direction: "in",
          amount: refundAmount,
          balanceAfter: wallet.balance,
          status: "success",
          transactionCode: buildTransactionCode("REFUND"),
          description: "Hoàn tiền đơn hàng đã hủy",
          metadata: {
            orderCode: order.orderCode,
            reason,
            sourceMethod: payment.method,
            policyVersion: refundMetadata.policyVersion,
            refundRate: refundMetadata.rate,
          },
        },
      ],
      { session },
    );

    refunded.push({
      paymentId: payment._id as Types.ObjectId,
      amount: refundAmount,
    });
    if (payment.method === "payos" && (refundSystemCancellation || isArrivalCancellationPolicy(order))) {
      await Refund.updateOne({ paymentId: payment._id }, { $setOnInsert: {
        orderId: order._id, customerId: payment.customerId, amount: refundAmount, reason,
        referenceId: "REFUND" + payment._id.toString(), sourceMethod: "payos",
      }, $set: { status: "succeeded", channel: "handigo_wallet", destination: "handigo_wallet",
        completedAt: new Date(), nextRetryAt: null } }, { session, upsert: true, runValidators: true });
    }
  }

  return refunded;
};

const compensateProviderPayments = async (
  order: IOrder,
  session: ClientSession,
) => {
  if (!order.providerId || (!isQuotationDepositPolicy(order) && getStoredRefundRate(order) >= 100)) return;

  const provider = await Provider.findOne({
    _id: order.providerId,
    isDeleted: false,
  })
    .select("userId")
    .session(session);
  if (!provider) return;

  const payments = await Payment.find({
    orderId: order._id,
    status: { $in: ["paid", "refunded"] },
    compensatedToProviderId: null,
  }).session(session);

  for (const payment of payments) {
    const cancellationFee =
      getPaidPaymentAmount(payment) - getPaymentRefundAmount(order, payment);
    const compensationRate = getStoredCompensationRate(order);
    const compensationAmount = Math.max(0, Math.round(cancellationFee * compensationRate));
    if (compensationAmount === 0) continue;

    const claimedPayment = await Payment.findOneAndUpdate(
      {
        _id: payment._id,
        status: { $in: ["paid", "refunded"] },
        compensatedToProviderId: null,
      },
      {
        $set: {
          compensatedToProviderId: provider._id,
          compensatedAt: new Date(),
          metadata: mergePaymentMetadata(payment, {
            cancellationCompensation: {
              policyVersion:
                order.cancellation?.refundPolicy?.policyVersion ||
                "LEGACY_FULL_REFUND",
              amount: compensationAmount,
              rate: compensationRate * 100,
            },
          }),
        },
      },
      { returnDocument: "after", session, runValidators: true },
    );
    if (!claimedPayment) continue;

    let wallet = await Wallet.findOne({
      userId: provider.userId,
      isDeleted: false,
    }).session(session);
    if (!wallet) {
      wallet = await Wallet.create(
        [
          {
            userId: provider.userId,
            balance: 0,
            pendingBalance: 0,
            currency: "VND",
          },
        ],
        { session },
      ).then((items) => items[0]);
    }
    if (!wallet) {
      throw new AppError("Không thể tạo ví bồi thường cho provider", 500);
    }

    wallet.balance += compensationAmount;
    await wallet.save({ session });

    await WalletTransaction.create(
      [
        {
          walletId: wallet._id,
          userId: provider.userId,
          relatedOrderId: order._id,
          relatedPaymentId: payment._id,
          type: "provider_earning",
          direction: "in",
          amount: compensationAmount,
          balanceAfter: wallet.balance,
          status: "success",
          transactionCode: buildTransactionCode("CANCEL_COMP"),
          description: isArrivalCancellationPolicy(order)
            ? "Hỗ trợ 5.000đ khi thợ hủy sau khi đã đến nơi"
            : isQuotationDepositPolicy(order)
          ? "Nhận tiền cọc khi hủy đơn báo giá đã có thợ nhận"
            : "Bồi thường phí hủy đơn từ khách hàng",
          metadata: {
            source: isArrivalCancellationPolicy(order) ? "provider_arrival_cancellation"
              : isQuotationDepositPolicy(order) ? "quotation_inspection_deposit" : "cancellation_fee",
            orderCode: order.orderCode,
            policyVersion:
              order.cancellation?.refundPolicy?.policyVersion ||
              "LEGACY_FULL_REFUND",
            refundRate: getStoredRefundRate(order),
          },
        },
      ],
      { session },
    );
  }
};

const compensateProviderPaymentsInTransaction = async (
  orderId: Types.ObjectId | string,
) => {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const order = await Order.findById(orderId).session(session);
      if (!order || order.status !== "cancelled") return;
      await compensateProviderPayments(order, session);
    });
  } finally {
    await session.endSession();
  }
};

const refreshCancelledOrderPaymentStatus = async (
  orderId: Types.ObjectId | string,
  session?: ClientSession,
) => {
  const queryOptions = session ? { session } : undefined;
  const [paidPayment, refundedPayment] = await Promise.all([
    Payment.exists({ orderId, status: "paid" }).session(session || null),
    Payment.exists({ orderId, status: "refunded" }).session(session || null),
  ]);

  if (paidPayment) {
    return;
  }

  await Order.updateOne(
    { _id: orderId, status: "cancelled" },
    {
      $set: {
        paymentStatus: refundedPayment ? "refunded" : "unpaid",
        readyForMatching: false,
      },
    },
    queryOptions,
  );
};

const storePayosRefundMetadata = async (
  paymentId: Types.ObjectId,
  refund: Record<string, unknown>,
) => {
  const payment = await Payment.findById(paymentId).select("metadata");
  if (!payment) {
    return;
  }

  const currentMetadata =
    (payment.metadata as Record<string, unknown> | null) || {};
  const currentRefund =
    (currentMetadata.refund as Record<string, unknown> | undefined) || {};
  payment.metadata = {
    ...currentMetadata,
    refund: { ...currentRefund, ...refund },
  };
  await payment.save();
};

const isDuplicateKeyError = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  "code" in error &&
  (error as { code?: number }).code === 11000;

const ensurePayosRefundRecord = async (
  payment: IPayment,
  order: IOrder,
  reason: string,
  amount: number,
) => {
  const referenceId = "REFUND" + payment._id.toString();
  let refund: IRefund | null = null;
  try {
    refund = await Refund.findOneAndUpdate(
      { paymentId: payment._id },
      {
        $setOnInsert: {
          paymentId: payment._id,
          orderId: order._id,
          customerId: payment.customerId,
          amount,
          reason,
          currency: "VND",
          sourceMethod: "payos",
          status: "requested",
          referenceId,
          nextRetryAt: new Date(),
        },
      },
      { returnDocument: "after", upsert: true, runValidators: true },
    );
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
    refund = await Refund.findOne({ paymentId: payment._id });
  }
  if (!refund) {
    throw new AppError("Không thể tạo yêu cầu hoàn tiền PayOS", 500);
  }

  const currentRefund = (
    payment.metadata as { refund?: LegacyRefundMetadata } | null
  )?.refund;
  if (!currentRefund?.status) {
    await storePayosRefundMetadata(payment._id as Types.ObjectId, {
      status: "requested",
      referenceId,
      amount,
      sourceMethod: "payos",
      requestedAt: new Date(),
    });
  }

  return refund;
};

const claimRefund = async (refundId: Types.ObjectId) => {
  const now = new Date();
  return Refund.findOneAndUpdate(
    {
      _id: refundId,
      isDeleted: false,
      status: { $in: ["requested", "requesting", "pending", "failed"] },
      $and: [
        {
          $or: [
            { nextRetryAt: null },
            { nextRetryAt: { $exists: false } },
            { nextRetryAt: { $lte: now } },
          ],
        },
        {
          $or: [
            { leaseExpiresAt: null },
            { leaseExpiresAt: { $exists: false } },
            { leaseExpiresAt: { $lte: now } },
          ],
        },
      ],
    },
    {
      $set: {
        status: "requesting",
        leaseOwner: REFUND_WORKER_ID,
        leaseExpiresAt: new Date(now.getTime() + REFUND_LEASE_MS),
        lastAttemptAt: now,
        lastError: null,
      },
    },
    { returnDocument: "after", runValidators: true },
  );
};

const notifyAdminsAboutManualRefund = async (refund: IRefund) => {
  if (refund.adminAlertedAt) return;

  const admins = await User.find({
    role: "ADMIN",
    status: "active",
    isDeleted: false,
  }).select("_id");

  await Promise.all(
    admins.map((admin) =>
      createNotificationRecord({
        userId: admin._id,
        type: "PAYMENT",
        title: "Hoàn tiền PayOS cần xử lý thủ công",
        content: `Hoàn tiền ${refund.referenceId} đã vượt quá số lần thử tự động.`,
        data: {
          refundId: refund._id,
          paymentId: refund.paymentId,
          orderId: refund.orderId,
          amount: refund.amount,
          status: refund.status,
        },
      }),
    ),
  );

  await Refund.updateOne(
    { _id: refund._id, adminAlertedAt: null },
    { $set: { adminAlertedAt: new Date() } },
  );
};

const recordRefundFailure = async (refund: IRefund, error: unknown) => {
  const failedRefund = await Refund.findOneAndUpdate(
    { _id: refund._id, leaseOwner: REFUND_WORKER_ID },
    {
      $inc: { attemptCount: 1 },
      $set: {
        lastError: error instanceof Error ? error.message : "Lỗi không xác định",
        leaseOwner: null,
        leaseExpiresAt: null,
      },
    },
    { returnDocument: "after", runValidators: true },
  );
  if (!failedRefund) return;

  const decision = getRefundRetryDecision(
    failedRefund.attemptCount,
    failedRefund.maxAttempts,
  );
  const updatedRefund = await Refund.findByIdAndUpdate(
    failedRefund._id,
    {
      $set: {
        status: decision.status,
        nextRetryAt: decision.nextRetryAt,
        manualReviewAt:
          decision.status === "manual_review" ? new Date() : null,
      },
    },
    { returnDocument: "after", runValidators: true },
  );
  if (!updatedRefund) return;

  await storePayosRefundMetadata(updatedRefund.paymentId, {
    status: updatedRefund.status,
    referenceId: updatedRefund.referenceId,
    sourceMethod: "payos",
    destination: updatedRefund.destination,
    amount: updatedRefund.amount,
    retryCount: updatedRefund.attemptCount,
    nextRetryAt: updatedRefund.nextRetryAt,
    reason: updatedRefund.lastError,
  });

  if (updatedRefund.status === "manual_review") {
    await notifyAdminsAboutManualRefund(updatedRefund);
  }
};

const isPayoutSucceeded = (payout: Payout) =>
  payout?.approvalState === "COMPLETED" &&
  Array.isArray(payout.transactions) &&
  payout.transactions.some((item) => item.state === "SUCCEEDED");

const isPayoutFailed = (payout: Payout) =>
  ["REJECTED", "CANCELLED", "FAILED"].includes(payout?.approvalState) ||
  (Array.isArray(payout?.transactions) &&
    payout.transactions.some((item) =>
      ["CANCELLED", "REVERSED", "FAILED"].includes(item.state),
    ));

const buildPayoutAuditSnapshot = (payout: Payout) => ({
  approvalState: payout?.approvalState || null,
  transactionStates: Array.isArray(payout?.transactions)
    ? payout.transactions.map((item) => item.state).filter(Boolean)
    : [],
  capturedAt: new Date(),
});

const finalizePayosRefund = async (
  payment: IPayment,
  payout: Payout,
  reason: string,
  finalizedRefundAmount?: number,
) => {
  const now = new Date();
  const existingRefund =
    ((payment.metadata as Record<string, unknown> | null)?.refund as
      | Record<string, unknown>
      | undefined) || {};
  const refundMetadata = {
    ...existingRefund,
    status: "succeeded",
    sourceMethod: "payos",
    destination: "source_account",
    payoutId: payout.id,
    referenceId: payout.referenceId,
    completedAt: now,
    approvalState: payout.approvalState,
  };
  const refundAmount = Number(
    finalizedRefundAmount ?? existingRefund.amount ?? payment.amount,
  );

  await storePayosRefundMetadata(
    payment._id as Types.ObjectId,
    refundMetadata,
  );
  await Refund.updateOne(
    { paymentId: payment._id },
    {
      $set: {
        status: "succeeded",
        channel: "payos_payout",
        destination: "source_account",
        payoutId: payout.id,
        approvalState: payout.approvalState,
        providerResponse: buildPayoutAuditSnapshot(payout),
        completedAt: now,
        nextRetryAt: null,
        leaseOwner: null,
        leaseExpiresAt: null,
        lastError: null,
      },
    },
    { runValidators: true },
  );

  const refundedPayment = await Payment.findOneAndUpdate(
    { _id: payment._id, status: "paid" },
    {
      $set: {
        status: "refunded",
        refundedAt: now,
        refundReason: reason,
      },
    },
    { returnDocument: "after", runValidators: true },
  );

  if (!refundedPayment) {
    return;
  }

  await refreshCancelledOrderPaymentStatus(payment.orderId);
  try {
    await createNotificationRecord({
      userId: payment.customerId,
      type: "PAYMENT",
      title: "Hoàn tiền thành công",
      content: "Tiền của đơn hàng đã hủy đã được hoàn về tài khoản thanh toán.",
      data: {
        orderId: payment.orderId,
        paymentId: payment._id,
        amount: refundAmount,
        payoutId: payout.id,
      },
    });
  } catch (error) {
    cancellationLogger.error("Không thể tạo thông báo hoàn tiền.", error, {
      paymentId: payment._id.toString(),
      payoutId: payout.id,
    });
  }
};

const reconcilePayosRefund = async (
  payment: IPayment,
  refund: IRefund,
  reason: string,
  payoutId: string,
) => {
  const payout = await payoutPayos.payouts.get(payoutId);

  if (isPayoutSucceeded(payout)) {
    await finalizePayosRefund(payment, payout, reason, refund.amount);
    return;
  }

  if (isPayoutFailed(payout)) {
    throw new AppError("Payout PayOS hoàn tiền đã thất bại", 502);
  }

  await storePayosRefundMetadata(payment._id as Types.ObjectId, {
    status: "pending",
    sourceMethod: "payos",
    destination: "source_account",
    payoutId: payout.id,
    referenceId: payout.referenceId,
    approvalState: payout.approvalState,
    checkedAt: new Date(),
  });
  await Refund.updateOne(
    { _id: refund._id, leaseOwner: REFUND_WORKER_ID },
    {
      $set: {
        status: "pending",
        channel: "payos_payout",
        destination: "source_account",
        payoutId: payout.id,
        approvalState: payout.approvalState,
        providerResponse: buildPayoutAuditSnapshot(payout),
        nextRetryAt: new Date(Date.now() + REFUND_PENDING_RECHECK_MS),
        leaseOwner: null,
        leaseExpiresAt: null,
      },
    },
    { runValidators: true },
  );
};

const refundPayosPaymentToWallet = async (
  payment: IPayment,
  order: IOrder,
  reason: string,
  refundAmount: number,
) => {
  const session = await mongoose.startSession();
  let walletRefund: WalletRefundResult | null = null;
  const refundOrigin = order.cancellation?.refundPolicy?.policyVersion === CUSTOMER_CANCELLATION_POLICY_VERSION
    ? "customer_cancellation_window"
    : order.reassignment?.automatic && order.reassignment.status === "failed"
      ? "replacement_unavailable" : "wallet_refund_policy";

  try {
    await session.withTransaction(async () => {
      walletRefund = null;
      const existingRefund = await WalletTransaction.findOne({
        relatedPaymentId: payment._id,
        type: "refund",
        status: "success",
      }).session(session);

      if (existingRefund) {
        await Payment.updateOne(
          { _id: payment._id, status: "paid" },
          {
            $set: {
              status: "refunded",
              refundedAt: existingRefund.createdAt,
              refundReason: reason,
            },
          },
          { session, runValidators: true },
        );
        await refreshCancelledOrderPaymentStatus(order._id as Types.ObjectId, session);
        return;
      }

      const transactionalPayment = await Payment.findById(payment._id)
        .select("status metadata")
        .session(session);
      if (!transactionalPayment || transactionalPayment.status !== "paid") return;

      const currentRefund = (
        transactionalPayment.metadata as {
          refund?: LegacyRefundMetadata & { reason?: string };
        } | null
      )?.refund;
      if (hasPayosPayoutAttempt(currentRefund)) {
        throw new AppError(
          "Khoản hoàn đã có dấu vết chi tiền PayOS; cần đối soát trước khi hoàn vào ví.",
          409,
        );
      }
      if (
        currentRefund?.status === "retry_required" &&
        currentRefund.reason !== PAYOS_SOURCE_ACCOUNT_UNAVAILABLE_MESSAGE
      ) {
        throw new AppError(
          "Không thể hoàn vào ví vì trạng thái payout trước đó chưa chắc chắn",
          409,
        );
      }

      const now = new Date();
      const claimedPayment = await Payment.findOneAndUpdate(
        {
          _id: payment._id,
          status: "paid",
          "metadata.refund.payoutId": null,
        },
        {
          $set: {
            status: "refunded",
            refundedAt: now,
            refundReason: reason,
            metadata: {
              ...((transactionalPayment.metadata as Record<string, unknown>) || {}),
              refund: {
                status: "succeeded",
                channel: "handigo_wallet",
                sourceMethod: "payos",
                destination: "handigo_wallet",
                referenceId: "REFUND" + payment._id.toString(),
                fallbackReason: refundOrigin,
                amount: refundAmount,
                completedAt: now,
              },
            },
          },
        },
        { returnDocument: "after", session, runValidators: true },
      );
      if (!claimedPayment) {
        throw new AppError("Giao dịch đã thay đổi. Chưa cộng tiền vào ví; vui lòng đối soát lại.", 409);
      }

      let wallet = await Wallet.findOne({
        userId: payment.customerId,
        isDeleted: false,
      }).session(session);
      if (!wallet) {
        [wallet] = await Wallet.create(
          [
            {
              userId: payment.customerId,
              balance: 0,
              pendingBalance: 0,
              currency: "VND",
            },
          ],
          { session },
        );
      }

      wallet.balance += refundAmount;
      await wallet.save({ session });

      await WalletTransaction.create(
        [
          {
            walletId: wallet._id,
            userId: payment.customerId,
            relatedOrderId: order._id,
            relatedPaymentId: payment._id,
            type: "refund",
            direction: "in",
            amount: refundAmount,
            balanceAfter: wallet.balance,
            status: "success",
            transactionCode: buildTransactionCode("REFUND"),
            description: "Hoàn tiền đơn hàng đã hủy",
            metadata: {
              orderCode: order.orderCode,
              reason,
              sourceMethod: "payos",
              fallbackReason: refundOrigin,
            },
          },
        ],
        { session },
      );

      walletRefund = {
        paymentId: payment._id as Types.ObjectId,
        amount: refundAmount,
      };
      await refreshCancelledOrderPaymentStatus(order._id as Types.ObjectId, session);
    });
  } finally {
    await session.endSession();
  }

  await Refund.updateOne(
    { paymentId: payment._id },
    {
      $set: {
        status: "succeeded",
        channel: "handigo_wallet",
        destination: "handigo_wallet",
        completedAt: new Date(),
        nextRetryAt: null,
        leaseOwner: null,
        leaseExpiresAt: null,
        lastError: null,
      },
    },
    { runValidators: true },
  );

  if (walletRefund) {
    try {
      await createNotificationRecord({
        userId: payment.customerId,
        type: "PAYMENT",
        title: "Hoàn tiền thành công",
        content:
          "Tiền thanh toán QR đã được hoàn vào ví Handigo của bạn.",
        data: {
          orderId: order._id,
          paymentId: payment._id,
          amount: refundAmount,
          refundChannel: "handigo_wallet",
        },
      });
    } catch (error) {
      cancellationLogger.error("Không thể gửi thông báo hoàn tiền về ví.", error, {
        orderId: order._id.toString(),
        paymentId: payment._id.toString(),
      });
    }
  }
};

const requestPayosRefund = async (
  payment: IPayment,
  order: IOrder,
  reason: string,
  refundAmount: number,
) => {
  if (refundAmount <= 0) return;
  const queuedRefund = await ensurePayosRefundRecord(
    payment,
    order,
    reason,
    refundAmount,
  );
  const refund = await claimRefund(queuedRefund._id as Types.ObjectId);
  if (!refund) return;

  try {
    if (refund.payoutId) {
      await reconcilePayosRefund(payment, refund, reason, refund.payoutId);
      return;
    }
    if (hasPayosPayoutAttempt(refund)) {
      throw new AppError("Khoản hoàn PayOS cũ chưa rõ kết quả; cần đối soát trước khi hoàn vào ví.", 409);
    }
    // Chính sách hiện tại: hoàn QR vào ví, không tạo lệnh chi PayOS mới.
    await refundPayosPaymentToWallet(payment, order, reason, refundAmount);
  } catch (error) {
    await recordRefundFailure(refund, error);
    throw error;
  }
};

const settlePendingPayosPayment = async (
  payment: IPayment,
  order: IOrder,
  reason: string,
) => {
  if (!payment.gatewayOrderCode) {
    await Payment.updateOne(
      { _id: payment._id, status: "pending" },
      {
        $set: {
          status: "failed",
          failedAt: new Date(),
          failureReason: "Đơn hàng đã hủy",
        },
      },
    );
    return;
  }

  const paymentLink = await payos.paymentRequests.get(
    Number(payment.gatewayOrderCode),
  );

  if (paymentLink.status === "PAID" || paymentLink.amountPaid > 0) {
    const paidAt = new Date();
    const paidPayment = await Payment.findOneAndUpdate(
      { _id: payment._id, status: "pending" },
      {
        $set: {
          status: "paid",
          paidAt,
          metadata: {
            ...((payment.metadata as Record<string, unknown>) || {}),
            actualAmountPaid: paymentLink.amountPaid,
          },
        },
      },
      { returnDocument: "after", runValidators: true },
    );

    if (paidPayment) {
      const actualPaidAmount = getPaidPaymentAmount(paidPayment);
      const refundAmount = getPaymentRefundAmount(order, paidPayment);
      const cancellationFee = actualPaidAmount - refundAmount;
      const providerCompensation = order.providerId
        ? Math.round(cancellationFee * getStoredCompensationRate(order))
        : 0;
      const platformRetainedAmount = cancellationFee - providerCompensation;

      const detectedPaymentStatus =
        payment.paymentType === "inspection_deposit" ||
          paymentLink.amountPaid < payment.amount
          ? "partially_paid"
          : "paid";
      await Order.updateOne(
        { _id: order._id, status: "cancelled" },
        {
          $set: {
            paymentStatus: detectedPaymentStatus,
            readyForMatching: false,
          },
          ...(order.cancellation?.refundPolicy
            ? {
              $inc: {
                "cancellation.refundPolicy.paidAmount": actualPaidAmount,
                "cancellation.refundPolicy.refundAmount": refundAmount,
                "cancellation.refundPolicy.cancellationFee": cancellationFee,
                "cancellation.refundPolicy.providerCompensation":
                  providerCompensation,
                "cancellation.refundPolicy.platformRetainedAmount":
                  platformRetainedAmount,
              },
            }
            : {}),
        },
      );

      await compensateProviderPaymentsInTransaction(order._id as Types.ObjectId);

      await requestPayosRefund(
        paidPayment,
        order,
        reason,
        refundAmount,
      );
    }
    return;
  }

  if (!["CANCELLED", "EXPIRED", "FAILED"].includes(paymentLink.status)) {
    await payos.paymentRequests.cancel(
      Number(payment.gatewayOrderCode),
      "Đơn hàng Handigo đã hủy",
    );
  }

  await Payment.updateOne(
    { _id: payment._id, status: "pending" },
    {
      $set: {
        status: "failed",
        failedAt: new Date(),
        failureReason: "Đơn hàng đã hủy trước khi thanh toán",
      },
    },
  );
};

export const settleCancelledOrderPayments = async (
  orderId: string | Types.ObjectId,
  reason: string,
) => {
  const order = await Order.findById(orderId);
  if (!order || order.status !== "cancelled") {
    return;
  }

  const payments = await Payment.find({
    orderId: order._id,
    method: "payos",
    status: { $in: ["pending", "paid"] },
  });

  await compensateProviderPaymentsInTransaction(order._id as Types.ObjectId);

  for (const payment of payments) {
    try {
      if (payment.status === "pending") {
        await settlePendingPayosPayment(payment, order, reason);
      } else {
        await requestPayosRefund(
          payment,
          order,
          reason,
          getPaymentRefundAmount(order, payment),
        );
      }
    } catch (error) {
      cancellationLogger.error("Không thể xử lý hoàn tiền PayOS.", error, {
        orderId: order._id.toString(),
        paymentId: payment._id.toString(),
      });
    }
  }

  await refreshCancelledOrderPaymentStatus(order._id as Types.ObjectId);
};

const notifyCancellation = async (
  order: IOrder,
  walletRefunds: WalletRefundResult[],
  reason: string,
  systemCancellationType?: SystemCancellationType,
) => {
  const customerNotification =
    systemCancellationType === "payment_timeout"
      ? {
        title: "Đơn hàng đã hủy do quá hạn thanh toán",
        content:
          "Đơn " +
          order.orderCode +
          " đã tự động hủy vì bạn chưa thanh toán trong thời hạn giữ lịch.",
      }
      : systemCancellationType === "provider_unavailable"
        ? {
          title: "Đơn hàng đã hủy vì chưa tìm được chuyên gia",
          content:
            "Handigo chưa tìm được chuyên gia nhận đơn " +
            order.orderCode +
            " trong thời gian quy định. Vui lòng đặt lại khi phù hợp.",
        }
        : {
          title: "Đơn hàng đã được hủy",
          content: "Đơn " + order.orderCode + " đã được hủy. Lý do: " + reason,
        };

  await createNotificationRecord({
    userId: order.customerId,
    type: "ORDER",
    title: customerNotification.title,
    content: customerNotification.content + (order.reassignment?.automatic && order.reassignment.status === "failed"
      ? (order.inspectionRequired
        ? " Bạn được tặng voucher giảm 10.000đ phí cọc cho đơn báo giá tiếp theo, không hết hạn và không yêu cầu giá trị đơn tối thiểu. Toàn bộ tiền cọc thực trả được hoàn về ví Handigo."
        : " Bạn được tặng voucher giảm 10% không hết hạn, không yêu cầu giá trị đơn tối thiểu. Khoản đã thanh toán qua ví hoặc QR được hoàn về ví Handigo; tiền mặt không phát sinh hoàn tiền.")
      : "") + (isArrivalCancellationPolicy(order)
      ? " Thợ đã đến nơi; 5.000đ được chuyển vào ví thợ. Khoản đã thanh toán còn lại được hoàn về ví Handigo của bạn; tiền mặt chưa thu không phát sinh hoàn tiền. Hệ thống không tìm thợ thay thế."
      : "") + (isQuotationDepositPolicy(order)
      ? " Tiền cọc khảo sát được chuyển cho thợ, không hoàn lại cho khách."
      : ""),
    data: {
      orderId: order._id,
      orderCode: order.orderCode,
      status: "cancelled",
      reason,
      systemCancellationType,
    },
  });

  for (const refund of walletRefunds) {
    await createNotificationRecord({
      userId: order.customerId,
      type: "PAYMENT",
      title: "Hoàn tiền thành công",
      content: "Tiền đã được hoàn về ví Handigo của bạn.",
      data: {
        orderId: order._id,
        paymentId: refund.paymentId,
        amount: refund.amount,
      },
    });
  }

  if (order.providerId) {
    const provider = await Provider.findById(order.providerId).select("userId");
    if (provider) {
      emitToUser(provider.userId.toString(), "order:updated", { orderId: order._id.toString() });
      await createNotificationRecord({
        userId: provider.userId,
        type: "ORDER",
        title: "Đơn hàng đã được hủy",
        content: "Đơn " + order.orderCode + " đã được hủy." + (isArrivalCancellationPolicy(order)
          ? " Ví của bạn đã được cộng 5.000đ hỗ trợ sau khi đến nơi."
          : "") + (isQuotationDepositPolicy(order)
          ? " Tiền cọc khảo sát đã thanh toán được cộng vào ví của bạn."
          : ""),
        data: {
          orderId: order._id,
          orderCode: order.orderCode,
          status: "cancelled",
          reason,
        },
      });
    }
  }
};

export const cancelOrdersWithSettlement = async (
  inputs: CancelOrderInput[],
): Promise<IOrder[]> => {
  for (const input of inputs) {
    if (input.customerNoShowReview && (input.role !== "admin"
      || (input.customerNoShowReview.automated ? !input.system || !!input.actorId : !input.actorId || input.system))) {
      throw new AppError("Chỉ quản trị viên hoặc luồng xác minh hệ thống được chấp thuận báo cáo khách vắng mặt.", 403);
    }
    assertObjectId(input.orderId, "ID đơn hàng");
    if (!input.actorId && (!input.system || input.role !== "admin")) {
      throw new AppError("Không xác định được người thực hiện hủy đơn", 401);
    }
    if (input.actorId) {
      assertObjectId(input.actorId, "ID người thực hiện");
    }

    const reason = input.reason.trim();
    if (!reason) {
      throw new AppError("Vui lòng cung cấp lý do hủy.", 400);
    }
  }

  const session = await mongoose.startSession();
  let results: Array<{
    input: CancelOrderInput;
    order: IOrder;
    newlyCancelled: boolean;
    walletRefunds: WalletRefundResult[];
    skipped?: boolean;
  }> = [];

  try {
    await withTransactionRetry(session, async () => {
      results = [];
      for (const input of inputs) {
        const reason = input.reason.trim();
        const order = await Order.findById(input.orderId).session(session);
        if (!order || order.isDeleted) {
          throw new AppError("Đơn hàng không tồn tại.", 404);
        }

        await assertCancellationAccess(order, input, session);

        if (input.system && input.expectedUpdatedAt && (
          order.updatedAt?.getTime() !== input.expectedUpdatedAt.getTime()
          || (input.systemCancellationType === "payment_timeout" && (order.paymentStatus !== "unpaid" || order.paymentMethod === "cash"))
          || (input.systemCancellationType === "provider_late" && (order.status !== "accepted" || order.arrival || order.customerNoShow))
          || (input.systemCancellationType === "reassignment_timeout" && (order.status !== "created"
            || !["declined", "expired"].includes(order.reassignment?.status ?? "")))
          || (input.systemCancellationType === "work_confirmation_timeout" && (order.status !== "in_progress"
            || !order.workConfirmation?.expiresAt || order.workConfirmation.expiresAt > new Date()))
        )) {
          results.push({ input, order, newlyCancelled: false, walletRefunds: [], skipped: true });
          continue;
        }

        // Thợ có thể vừa nhận đơn khi bộ quét hết hạn đang chạy.
        if (input.system && input.systemCancellationType === "provider_unavailable"
          && order.status !== "created") {
          results.push({ input, order, newlyCancelled: false, walletRefunds: [], skipped: true });
          continue;
        }

        if (order.status === "cancelled") {
          if (input.quotationRejection) throw new ActionPreconditionError("Đơn đã được hủy trước đó. Vui lòng kiểm tra trạng thái báo giá và khoản hoàn hiện tại.");
          results.push({ input, order, newlyCancelled: false, walletRefunds: [] });
          continue;
        }

        if (input.role === "customer" && order.status === "in_progress") {
          throw new AppError("Thợ đã bắt đầu làm việc, bạn không thể hủy đơn hàng.", 409);
        }

        const missedWorkConfirmation = input.system && input.systemCancellationType === "work_confirmation_timeout"
          && order.status === "in_progress";
        if (!missedWorkConfirmation && !CANCELLABLE_STATUSES.includes(order.status as any)) {
          throw new AppError(
            'Không thể hủy đơn hàng ở trạng thái "' + order.status + '".',
            400,
          );
        }

        if (input.quotationRejection) {
          const expected = input.quotationRejection;
          if (input.role !== "customer" || order.currentQuotationId?.toString() !== expected.quotationId) {
            throw new ActionPreconditionError("Báo giá hiện tại đã thay đổi. Vui lòng xem và xác nhận lại.");
          }
          // Khóa phiên bản trong cùng transaction hủy và hoàn tiền, tránh từ chối báo giá vừa sửa.
          const rejected = await RepairQuotation.findOneAndUpdate({
            _id: expected.quotationId, orderId: order._id, customerId: order.customerId,
            status: "pending", isDeleted: false,
            ...(expected.revision === 0 ? { $or: [{ revision: 0 }, { revision: { $exists: false } }] } : { revision: expected.revision }),
          }, { $set: { status: "rejected", rejectedAt: new Date(), rejectionReason: expected.reason ?? null } },
          { session, runValidators: true, returnDocument: "after" });
          if (!rejected) throw new ActionPreconditionError("Báo giá đã thay đổi hoặc không còn chờ phản hồi. Vui lòng kiểm tra lại.");
        }

      const cancelledAt = new Date();
      if (input.customerNoShowReview) {
        await settleCustomerNoShow(order, input.actorId, input.customerNoShowReview, session);
      }
      const paidAmount = await getPaidOrderAmount(
        order._id as Types.ObjectId,
        session,
      );
      const refundPolicy = await calculateOrderRefundPolicy(
        order,
        input.role,
        paidAmount,
        cancelledAt,
        session,
        input.system ? undefined : reason,
      );
      if (missedWorkConfirmation) {
        // Cửa sổ xác nhận hết hạn do hệ thống xử lý, hoàn toàn bộ số tiền thực thu.
        Object.assign(refundPolicy, { canCancel: true, refundRate: 100, refundAmount: paidAmount,
          cancellationFee: 0, providerCompensation: 0, providerCompensationRate: 0,
          platformRetainedAmount: 0, policyReason: "Thợ không xác nhận đang làm việc đúng hạn." });
      }
      if (!refundPolicy.canCancel) {
        throw new AppError(refundPolicy.policyReason, 409);
      }
      if (input.customerNoShowReview) {
        refundPolicy.policyVersion = "HANDIGO_CUSTOMER_NO_SHOW_V1";
        refundPolicy.policyReason = "Khách vắng mặt đã được xác minh; hoàn toàn bộ khoản đã thanh toán, Handigo chi riêng 5.000đ hỗ trợ thợ.";
      }
      if (input.confirmedExpectation && (
        refundPolicy.paidAmount !== input.confirmedExpectation.paidAmount
        || refundPolicy.refundAmount !== input.confirmedExpectation.refundAmount
        || refundPolicy.cancellationFee !== input.confirmedExpectation.cancellationFee
        || (input.confirmedExpectation.providerCompensation !== undefined
          && refundPolicy.providerCompensation !== input.confirmedExpectation.providerCompensation)
      )) {
        throw new ActionPreconditionError("Tiền hoàn hoặc tiền chuyển cho thợ đã thay đổi. Đơn chưa được hủy. Vui lòng kiểm tra và xác nhận lại.");
      }

      const cancellation: Record<string, unknown> = {
        cancelledByRole: input.role,
        reason,
        cancelledAt,
        refundPolicy: {
          policyVersion: refundPolicy.policyVersion,
          refundRate: refundPolicy.refundRate,
          paidAmount: refundPolicy.paidAmount,
          refundAmount: refundPolicy.refundAmount,
          cancellationFee: refundPolicy.cancellationFee,
          providerCompensation: refundPolicy.providerCompensation,
          providerCompensationRate: refundPolicy.providerCompensationRate,
          platformRetainedAmount: refundPolicy.platformRetainedAmount,
          hoursBeforeStart: refundPolicy.hoursBeforeStart,
          policyReason: refundPolicy.policyReason,
        },
      };
      if (input.actorId) {
        cancellation.cancelledBy = new Types.ObjectId(input.actorId);
      }

      const replacementFailed = input.system && input.systemCancellationType === "provider_unavailable"
        && order.reassignment?.status === "matching";
      const eligibleForReplacementVoucher = replacementFailed && order.reassignment?.automatic;
      const wasInProgress = order.status === "in_progress";

      const claimedOrder = await Order.findOneAndUpdate(
        {
          _id: order._id,
          status: order.status,
        },
        {
          $set: {
            status: "cancelled",
            readyForMatching: false,
            cancellation,
            ...(input.systemCancellationType === "payment_timeout" ? { bookingStatus: "expired" } : {}),
            ...(input.customerNoShowReview ? { customerNoShow: order.customerNoShow } : {}),
            ...(replacementFailed ? { "reassignment.status": "failed" } : {}),
          },
        },
        {
          returnDocument: "after",
          session,
          runValidators: true,
        },
      );

      if (!claimedOrder) {
        throw new AppError("Đơn hàng vừa được xử lý bởi yêu cầu khác.", 409);
      }

      if (eligibleForReplacementVoucher) {
        // Cấp mã trong cùng giao dịch hủy đơn, mã theo đơn ngăn cấp trùng khi thử lại.
        await Voucher.updateOne(
          { code: `HDREPLACE${claimedOrder._id.toString().toUpperCase()}` },
          { $setOnInsert: {
            ownerId: claimedOrder.customerId,
            code: `HDREPLACE${claimedOrder._id.toString().toUpperCase()}`,
            name: claimedOrder.inspectionRequired
              ? "Ưu đãi 10.000đ khi không tìm được thợ thay thế"
              : "Ưu đãi 10% khi không tìm được thợ thay thế",
            description: claimedOrder.inspectionRequired
              ? "Giảm 10.000đ tiền cọc đơn báo giá, không hết hạn, không yêu cầu giá trị đơn tối thiểu. Dùng một lần."
              : "Giảm 10% cho đơn giá cố định, không hết hạn, không yêu cầu giá trị đơn tối thiểu. Dùng một lần.",
            discountType: claimedOrder.inspectionRequired ? "AMOUNT" : "PERCENT",
            discountValue: claimedOrder.inspectionRequired ? 10000 : 10,
            minOrderAmount: 0, maxDiscountAmount: null,
            applicableOrderType: claimedOrder.inspectionRequired ? "variable_price" : "fixed_price",
            usageLimit: 1, perUserLimit: 1,
            isActive: true, status: "ACTIVE", neverExpires: true, startAt: cancelledAt,
            // Giữ trường ngày cho client cũ; neverExpires quyết định hiệu lực vĩnh viễn.
            endAt: new Date("9999-12-31T23:59:59.999Z"),
          } },
          { upsert: true, session, runValidators: true },
        );
      }
        await releaseVoucherReservation(claimedOrder._id, session);

        await OrderAssignment.updateMany(
          { orderId: claimedOrder._id, status: "pending" },
          {
            $set: {
              status: "cancelled",
              respondedAt: new Date(),
            },
          },
          { session },
        );

        if (
          claimedOrder.voucherSnapshot?.voucherId &&
          claimedOrder.voucherUsedAt
        ) {
          await updateStoredVoucher(claimedOrder.voucherSnapshot.voucherId,
            {
              _id: claimedOrder.voucherSnapshot.voucherId,
              usedCount: { $gt: 0 },
            },
            { $inc: { usedCount: -1 } },
            session,
          );
          await VoucherUsage.updateOne({ voucherId: claimedOrder.voucherSnapshot.voucherId, orderId: claimedOrder._id, status: "used" },
            { $set: { status: "restored", restoredAt: new Date() } }, { session, runValidators: true });
        }
        await releaseOrderPromotion(claimedOrder._id, session);

        await Payment.updateMany(
          {
            orderId: claimedOrder._id,
            method: "cash",
            status: "pending",
          },
          {
            $set: {
              status: "failed",
              failedAt: new Date(),
              failureReason: "Đơn hàng đã hủy",
            },
          },
          { session },
        );

        await prepareArrivalCancellationSettlement(claimedOrder, session);
        const walletRefunds = await refundWalletPayments(
          claimedOrder,
          reason,
          session,
          Boolean(input.system && input.systemCancellationType && !eligibleForReplacementVoucher),
        );
        await compensateProviderPayments(claimedOrder, session);

        if (!input.customerNoShowReview && claimedOrder.providerId && (wasInProgress || ["normal", "urgent"].includes(claimedOrder.orderType))) {
          await Provider.updateOne(
            { _id: claimedOrder.providerId },
            { $set: { availabilityStatus: "online" } },
            { session },
          );
        }

        await refreshCancelledOrderPaymentStatus(claimedOrder._id, session);
        results.push({ input, order: claimedOrder, newlyCancelled: true, walletRefunds });
      }
    });
  } finally {
    await session.endSession();
  }

  const orders: IOrder[] = [];
  for (const { input, order, newlyCancelled, walletRefunds, skipped } of results) {
    if (skipped) {
      orders.push(order);
      continue;
    }
    const reason = input.reason.trim();
    await settleCancelledOrderPayments(input.orderId, reason);

    if (newlyCancelled) {
      try {
        emitToUser(order.customerId.toString(), "order:updated", { orderId: input.orderId });
        await notifyCancellation(
          order,
          walletRefunds,
          reason,
          input.systemCancellationType,
        );
      } catch (error) {
        cancellationLogger.error("Không thể tạo thông báo hủy đơn.", error, {
          orderId: input.orderId,
        });
      }
    }

    const result = await Order.findById(input.orderId);
    if (!result) {
      throw new AppError("Đơn hàng không tồn tại.", 404);
    }

    orders.push(result);
  }
  return orders;
};

export const cancelOrderWithSettlement = async (input: CancelOrderInput): Promise<IOrder> => {
  const [order] = await cancelOrdersWithSettlement([input]);
  return order;
};

export const cancelSystemOrderWithSettlement = async (
  orderId: string,
  reason: string,
  systemCancellationType?: SystemCancellationType,
  expectedUpdatedAt?: Date,
) =>
  cancelOrderWithSettlement({
    orderId,
    role: "admin",
    reason,
    system: true,
    systemCancellationType,
    expectedUpdatedAt,
  });

export const backfillLegacyPayosRefunds = async (limit = 500) => {
  const payments = await Payment.find({
    method: "payos",
    status: { $in: ["paid", "refunded"] },
    "metadata.refund.status": { $exists: true },
    isDeleted: false,
  })
    .sort({ updatedAt: 1 })
    .limit(limit);

  let createdCount = 0;
  for (const payment of payments) {
    if (await Refund.exists({ paymentId: payment._id })) continue;

    const order = await Order.findById(payment.orderId).select(
      "customerId orderCode cancellation",
    );
    if (!order) continue;

    const legacyRefund =
      (
        payment.metadata as { refund?: LegacyRefundMetadata } | null
      )?.refund || {};
    const legacyStatus = String(legacyRefund.status || "requested");
    const status =
      payment.status === "refunded" || legacyStatus === "succeeded"
        ? "succeeded"
        : legacyStatus === "pending"
          ? "pending"
          : "failed";
    const referenceId =
      String(legacyRefund.referenceId || "") ||
      "REFUND" + payment._id.toString();

    const result = await Refund.updateOne(
      { paymentId: payment._id },
      {
        $setOnInsert: {
          paymentId: payment._id,
          orderId: payment.orderId,
          customerId: payment.customerId,
          amount: Number(legacyRefund.amount ?? payment.amount),
          reason:
            payment.refundReason ||
            order.cancellation?.reason ||
            "Hoàn tiền đơn hàng đã hủy",
          currency: "VND",
          sourceMethod: "payos",
          channel:
            legacyRefund.channel === "handigo_wallet"
              ? "handigo_wallet"
              : legacyRefund.payoutId
                ? "payos_payout"
                : null,
          destination:
            legacyRefund.destination === "handigo_wallet"
              ? "handigo_wallet"
              : legacyRefund.payoutId
                ? "source_account"
                : null,
          status,
          referenceId,
          payoutId: legacyRefund.payoutId || null,
          approvalState: legacyRefund.approvalState || null,
          attemptCount: Number(legacyRefund.retryCount || 0),
          nextRetryAt:
            status === "succeeded"
              ? null
              : legacyRefund.nextRetryAt || new Date(),
          completedAt:
            status === "succeeded"
              ? legacyRefund.completedAt || payment.refundedAt || new Date()
              : null,
        },
      },
      { upsert: true, runValidators: true },
    );
    if (result.upsertedCount > 0) createdCount += 1;
  }

  return { scannedCount: payments.length, createdCount };
};

const processRefundJob = async (refund: IRefund) => {
  const [payment, order] = await Promise.all([
    Payment.findById(refund.paymentId),
    Order.findById(refund.orderId),
  ]);

  if (payment?.status === "refunded") {
    await Refund.updateOne(
      { _id: refund._id },
      {
        $set: {
          status: "succeeded",
          completedAt: payment.refundedAt || new Date(),
          nextRetryAt: null,
          leaseOwner: null,
          leaseExpiresAt: null,
        },
      },
      { runValidators: true },
    );
    return;
  }

  if (!payment || !order || order.status !== "cancelled" || payment.status !== "paid") {
    const claimedRefund = await claimRefund(refund._id as Types.ObjectId);
    if (claimedRefund) {
      await recordRefundFailure(
        claimedRefund,
        new AppError("Dữ liệu payment hoặc order không hợp lệ để hoàn tiền", 409),
      );
    }
    return;
  }

  await requestPayosRefund(payment, order, refund.reason, refund.amount);
};

export const retryPayosRefundByPaymentId = async (paymentId: string) => {
  assertObjectId(paymentId, "ID giao dịch");
  const refund = await Refund.findOneAndUpdate(
    {
      paymentId,
      status: { $in: ["failed", "manual_review"] },
      isDeleted: false,
    },
    {
      $set: {
        status: "requested",
        attemptCount: 0,
        nextRetryAt: new Date(),
        leaseOwner: null,
        leaseExpiresAt: null,
        lastError: null,
        manualReviewAt: null,
        adminAlertedAt: null,
      },
    },
    { returnDocument: "after", runValidators: true },
  );
  if (!refund) {
    throw new AppError(
      "Không tìm thấy yêu cầu hoàn tiền PayOS cần thử lại",
      404,
    );
  }

  await storePayosRefundMetadata(refund.paymentId, {
    status: "requested",
    referenceId: refund.referenceId,
    sourceMethod: "payos",
    destination: refund.destination,
    amount: refund.amount,
    retryCount: 0,
    nextRetryAt: refund.nextRetryAt,
    reason: null,
  });

  try {
    await processRefundJob(refund);
  } catch (error) {
    cancellationLogger.error("Thử lại hoàn tiền PayOS chưa thành công.", error, {
      refundId: refund._id.toString(),
      paymentId,
    });
  }

  return Refund.findById(refund._id);
};

export const startRefundReconciliationMonitor = () => {
  if (refundMonitor) {
    return;
  }

  const scan = async () => {
    const now = new Date();
    await backfillLegacyPayosRefunds(100);
    const refunds = await Refund.find({
      status: { $in: ["requested", "requesting", "pending", "failed"] },
      isDeleted: false,
      $and: [
        {
          $or: [
            { nextRetryAt: null },
            { nextRetryAt: { $exists: false } },
            { nextRetryAt: { $lte: now } },
          ],
        },
        {
          $or: [
            { leaseExpiresAt: null },
            { leaseExpiresAt: { $exists: false } },
            { leaseExpiresAt: { $lte: now } },
          ],
        },
      ],
    })
      .sort({ updatedAt: 1 })
      .limit(100);

    for (const refund of refunds) {
      try {
        await processRefundJob(refund);
      } catch (error) {
        cancellationLogger.error("Đối soát payout PayOS thất bại.", error, {
          refundId: refund._id.toString(),
          paymentId: refund.paymentId.toString(),
          payoutId: refund.payoutId,
        });
      }
    }
  };

  scan().catch((error: unknown) =>
    cancellationLogger.error("Quét hoàn tiền PayOS ban đầu thất bại.", error),
  );
  refundMonitor = setInterval(() => {
    scan().catch((error: unknown) =>
      cancellationLogger.error("Quét hoàn tiền PayOS định kỳ thất bại.", error),
    );
  }, REFUND_RECONCILIATION_INTERVAL_MS);
  refundMonitor.unref();
};

export const stopRefundReconciliationMonitor = () => {
  if (!refundMonitor) {
    return;
  }

  clearInterval(refundMonitor);
  refundMonitor = null;
};
