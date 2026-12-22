import { PipelineStage, Types } from "mongoose";
import type { RequestUser } from "../middlewares/authContext";
import { Order } from "../models/order.model";
import { Payment } from "../models/payment.model";
import { Provider } from "../models/provider.model";
import { RepairQuotation } from "../models/repairQuotation.model";
import { Service } from "../models/service.model";
import { Wallet } from "../models/wallet.model";
import { WalletTransaction } from "../models/walletTransaction.model";
import { WithdrawRequest } from "../models/withdrawRequest.model";
import { AppError } from "../utils/appError";
import type { DashboardQuery } from "../validations/dashboard.validator";
import { completedRevenueFilter } from "./walletHistory.service";
import { emitToUser } from "../sockets/socketServer";

const dateMatch = (query: DashboardQuery, field = "createdAt") => {
  const range: Record<string, Date> = {};

  if (query.fromDate) range.$gte = query.fromDate;
  if (query.toDate) range.$lte = query.toDate;

  return Object.keys(range).length ? { [field]: range } : {};
};

const pagination = (page: number, limit: number, total: number) => ({
  page,
  limit,
  total,
  totalPages: Math.ceil(total / limit),
});

const sumAggregate = async (
  model: { aggregate: (pipeline: PipelineStage[]) => Promise<Array<{ total?: number }>> },
  match: Record<string, unknown>,
  amountExpression: string | Record<string, unknown>,
) => {
  const [result] = await model.aggregate([
    { $match: match },
    { $group: { _id: null, total: { $sum: amountExpression } } },
  ]);

  return result?.total || 0;
};

const formatGroup = (
  format: string,
  dateField = "createdAt",
  timezone?: string,
): Record<string, unknown> => ({
  $dateToString: { format, date: `$${dateField}`, ...(timezone ? { timezone } : {}) },
});

const seriesAggregate = async (
  model: { aggregate: (pipeline: PipelineStage[]) => Promise<Array<{ _id: string; amount: number; count?: number }>> },
  match: Record<string, unknown>,
  format: string,
  amountExpression: string | Record<string, unknown>,
  label: string,
  dateField = "createdAt",
  timezone?: string,
) => {
  const rows = await model.aggregate([
    { $match: match },
    {
      $group: {
        _id: formatGroup(format, dateField, timezone),
        amount: { $sum: amountExpression },
        count: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
    {
      $project: {
        _id: 0,
        [label]: "$_id",
        amount: 1,
        count: 1,
      },
    },
  ]);

  return rows;
};

const basePaymentMatch = (query: DashboardQuery) => ({
  status: "paid",
  isDeleted: false,
  ...dateMatch(query, "paidAt"),
});

const baseOrderMatch = (query: DashboardQuery) => ({
  isDeleted: false,
  ...dateMatch(query),
});

const baseTransactionMatch = (query: DashboardQuery) => ({
  status: "success",
  isDeleted: false,
  ...dateMatch(query),
});

const providerSettlementMatch = (query: DashboardQuery) => ({
  ...baseTransactionMatch(query),
  type: { $in: ["provider_earning", "platform_fee"] },
  "metadata.systemRevenueOnly": { $ne: true },
});

const providerNetEarningExpression = {
  $cond: [
    { $eq: ["$type", "provider_earning"] },
    "$amount",
    { $multiply: ["$amount", -1] },
  ],
};

// Mỗi đơn chỉ có một dòng, tính vào ngày quyết toán khi đã nhận đủ các khoản của đơn.
const providerIncomeStages = (
  providerId: Types.ObjectId, userId: Types.ObjectId, query: DashboardQuery,
): PipelineStage[] => [
  { $match: { providerId, status: "completed", paymentStatus: "paid", isDeleted: false } },
  { $lookup: {
    from: WalletTransaction.collection.name,
    localField: "_id", foreignField: "relatedOrderId",
    pipeline: [
      { $match: { userId, type: "provider_earning", direction: "in", status: "success", isDeleted: false, amount: { $gt: 0 },
        "metadata.systemRevenueOnly": { $ne: true } } },
      { $sort: { createdAt: 1, _id: 1 } },
      { $project: { createdAt: 1, amount: 1, metadata: 1 } },
    ],
    as: "credits",
  } },
  // Cọc và phần còn lại của báo giá là hai lần nhận tiền, mỗi phần chỉ lấy một lần.
  { $set: {
    settlement: { $first: { $filter: { input: "$credits", as: "credit",
      cond: { $eq: [{ $ifNull: ["$$credit.metadata.quotationId", null] }, null] } } } },
    remainder: { $first: { $filter: { input: "$credits", as: "credit",
      cond: { $and: [
        { $eq: ["$inspectionRequired", true] },
        { $ne: [{ $ifNull: ["$currentQuotationId", null] }, null] },
        { $eq: [{ $toString: "$$credit.metadata.quotationId" }, { $toString: "$currentQuotationId" }] },
      ] } } } },
  } },
  { $lookup: {
    from: RepairQuotation.collection.name,
    localField: "currentQuotationId", foreignField: "_id",
    let: { order: "$_id" },
    pipeline: [
      { $match: { providerId, isDeleted: false, directPaymentConfirmedAt: { $type: "date" },
        directPaymentConfirmedAmount: { $gt: 0 }, $expr: { $eq: ["$orderId", "$$order"] } } },
      { $project: { directPaymentConfirmedAmount: 1, directPaymentConfirmedAt: 1 } },
    ],
    as: "quotation",
  } },
  { $set: {
    direct: { $cond: [{ $and: ["$inspectionRequired", { $not: ["$remainder"] }] }, { $ifNull: [{ $first: "$quotation.directPaymentConfirmedAmount" }, 0] }, 0] },
    fee: { $cond: ["$settlement", { $ifNull: ["$settlement.metadata.platformFee", "$pricing.platformCommissionAmount", 0] }, 0] },
  } },
  // Báo giá có thể chỉ có khoản thanh toán sau khi hoàn thành, không có tiền cọc vào ví thợ.
  { $match: { $or: [
    { "settlement.createdAt": { $type: "date" } },
    { "remainder.createdAt": { $type: "date" } },
    { direct: { $gt: 0 } },
  ] } },
  { $set: {
    createdAt: { $max: ["$settlement.createdAt", "$remainder.createdAt",
      { $cond: [{ $gt: ["$direct", 0] }, { $first: "$quotation.directPaymentConfirmedAt" }, null] }] },
    net: { $add: [
      { $cond: ["$settlement", { $ifNull: ["$settlement.metadata.netEarning", "$pricing.providerEarningAmount",
        { $subtract: ["$settlement.amount", "$fee"] }] }, 0] },
      { $ifNull: ["$remainder.amount", 0] },
    ] },
  } },
  { $match: dateMatch(query) },
  { $project: {
    createdAt: 1,
    serviceId: 1,
    relatedOrderId: "$_id",
    amount: { $add: ["$net", "$direct"] },
    metadata: {
      orderCode: "$orderCode",
      paymentMethod: { $cond: [{ $gt: ["$direct", 0] }, "direct", "$paymentMethod"] },
      platformFee: "$fee",
      grossAmount: { $add: ["$net", "$direct", "$fee"] },
      netEarning: { $add: ["$net", "$direct"] },
      directAmount: { $cond: [{ $eq: ["$paymentMethod", "cash"] }, { $add: ["$net", "$direct"] }, "$direct"] },
    },
  } },
];

const providerEarningSeries = (format: string, label: string): PipelineStage.FacetPipelineStage[] => [
  { $group: {
    _id: formatGroup(format, "createdAt", "Asia/Ho_Chi_Minh"),
    amount: { $sum: "$amount" },
    grossAmount: { $sum: "$metadata.grossAmount" },
    count: { $sum: 1 },
  } },
  { $sort: { _id: 1 } },
  { $project: { _id: 0, [label]: "$_id", amount: 1, grossAmount: 1, count: 1 } },
];

const baseWithdrawalMatch = (query: DashboardQuery) => ({
  isDeleted: false,
  ...dateMatch(query),
});

const currentMonthQuery = (): Pick<DashboardQuery, "fromDate" | "toDate"> => {
  const offset = 7 * 60 * 60 * 1000;
  const now = new Date(Date.now() + offset);
  const fromDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) - offset);
  const toDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1) - offset - 1);

  return { fromDate, toDate };
};

const getProviderForUser = async (userId: string) => {
  const provider = await Provider.findOne({
    userId: new Types.ObjectId(userId),
    isDeleted: false,
  });

  if (!provider) {
    throw new AppError("Không tìm thấy hồ sơ nhà cung cấp", 404);
  }

  return provider;
};

export const getAdminOverview = async (query: DashboardQuery) => {
  const [
    revenue,
    platformRevenue,
    orderStats,
    withdrawalStats,
    providerEarnings,
  ] = await Promise.all([
    Payment.aggregate([
      { $match: basePaymentMatch(query) },
      {
        $group: {
          _id: null,
          totalRevenue: { $sum: "$amount" },
          totalDeposits: {
            $sum: {
              $cond: [{ $eq: ["$paymentType", "inspection_deposit"] }, "$amount", 0],
            },
          },
        },
      },
    ]),
    sumAggregate(
      WalletTransaction,
      { ...baseTransactionMatch(query), type: "platform_fee", direction: "out" },
      "$amount",
    ),
    Order.aggregate([
      { $match: baseOrderMatch(query) },
      {
        $group: {
          _id: null,
          totalOrders: { $sum: 1 },
          completedOrders: {
            $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] },
          },
          cancelledOrders: {
            $sum: { $cond: [{ $eq: ["$status", "cancelled"] }, 1, 0] },
          },
        },
      },
    ]),
    WithdrawRequest.aggregate([
      { $match: baseWithdrawalMatch(query) },
      {
        $group: {
          _id: null,
          totalWithdrawals: {
            $sum: { $cond: [{ $eq: ["$status", "approved"] }, "$amount", 0] },
          },
          pendingWithdrawalAmount: {
            $sum: { $cond: [{ $eq: ["$status", "pending"] }, "$amount", 0] },
          },
          pendingWithdrawals: {
            $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] },
          },
        },
      },
    ]),
    sumAggregate(
      WalletTransaction,
      providerSettlementMatch(query),
      providerNetEarningExpression,
    ),
  ]);

  return {
    totalRevenue: revenue[0]?.totalRevenue || 0,
    platformRevenue,
    totalOrders: orderStats[0]?.totalOrders || 0,
    completedOrders: orderStats[0]?.completedOrders || 0,
    cancelledOrders: orderStats[0]?.cancelledOrders || 0,
    totalDeposits: revenue[0]?.totalDeposits || 0,
    totalWithdrawals: withdrawalStats[0]?.totalWithdrawals || 0,
    providerEarnings,
    pendingWithdrawals: withdrawalStats[0]?.pendingWithdrawals || 0,
    pendingWithdrawalAmount: withdrawalStats[0]?.pendingWithdrawalAmount || 0,
  };
};

export const getAdminRevenue = async (query: DashboardQuery) => {
  const paidPaymentMatch = basePaymentMatch(query);
  const platformFeeMatch = {
    ...baseTransactionMatch(query),
    type: "platform_fee",
    direction: "out",
  };
  const completedOrderRevenueMatch = {
    ...baseTransactionMatch(query),
    ...completedRevenueFilter,
  };
  const depositMatch = {
    ...paidPaymentMatch,
    paymentType: "inspection_deposit",
  };
  const refundedPaymentMatch = {
    status: "refunded",
    isDeleted: false,
    ...dateMatch(query, "refundedAt"),
  };
  const collectedPaymentMatch = {
    status: { $in: ["paid", "refunded"] },
    isDeleted: false,
    ...dateMatch(query, "paidAt"),
  };
  const refundedAmountExpression = {
    $ifNull: ["$metadata.refund.amount", "$amount"],
  };
  const providerNetRevenueExpression = {
    $ifNull: ["$metadata.netEarning", 0],
  };
  const completedGrossRevenueExpression = {
    $ifNull: ["$metadata.grossAmount", "$amount"],
  };
  const cashCompletedRevenueMatch = {
    ...completedOrderRevenueMatch,
    "metadata.paymentMethod": "cash",
  };
  const onlineCompletedRevenueMatch = {
    ...completedOrderRevenueMatch,
    "metadata.paymentMethod": { $ne: "cash" },
  };

  const [
    revenueByDay,
    revenueByWeek,
    revenueByMonth,
    platformFeeByMonth,
    completedOrderRevenueByMonth,
    depositRevenueByMonth,
    platformFeeRevenue,
    completedOrderRevenue,
    depositRevenue,
    collectedPaymentRevenue,
    refundedRevenue,
    providerNetRevenue,
    cashCompletedRevenue,
    onlineCompletedRevenue,
    providerNetRevenueByMonth,
    collectedPaymentByDay,
  ] = await Promise.all([
    seriesAggregate(Payment, paidPaymentMatch, "%Y-%m-%d", "$amount", "day", "paidAt", "Asia/Ho_Chi_Minh"),
    seriesAggregate(Payment, paidPaymentMatch, "%G-W%V", "$amount", "week", "paidAt", "Asia/Ho_Chi_Minh"),
    seriesAggregate(Payment, paidPaymentMatch, "%Y-%m", "$amount", "month", "paidAt", "Asia/Ho_Chi_Minh"),
    seriesAggregate(WalletTransaction, platformFeeMatch, "%Y-%m", "$amount", "month", "createdAt", "Asia/Ho_Chi_Minh"),
    seriesAggregate(WalletTransaction, completedOrderRevenueMatch, "%Y-%m", completedGrossRevenueExpression, "month", "createdAt", "Asia/Ho_Chi_Minh"),
    seriesAggregate(Payment, depositMatch, "%Y-%m", "$amount", "month", "paidAt", "Asia/Ho_Chi_Minh"),
    sumAggregate(WalletTransaction, platformFeeMatch, "$amount"),
    sumAggregate(WalletTransaction, completedOrderRevenueMatch, completedGrossRevenueExpression),
    sumAggregate(Payment, depositMatch, "$amount"),
    sumAggregate(Payment, collectedPaymentMatch, "$amount"),
    sumAggregate(Payment, refundedPaymentMatch, refundedAmountExpression),
    sumAggregate(WalletTransaction, completedOrderRevenueMatch, providerNetRevenueExpression),
    sumAggregate(WalletTransaction, cashCompletedRevenueMatch, completedGrossRevenueExpression),
    sumAggregate(WalletTransaction, onlineCompletedRevenueMatch, completedGrossRevenueExpression),
    seriesAggregate(
      WalletTransaction,
      completedOrderRevenueMatch,
      "%Y-%m",
      providerNetRevenueExpression,
      "month",
      "createdAt",
      "Asia/Ho_Chi_Minh",
    ),
    seriesAggregate(Payment, collectedPaymentMatch, "%Y-%m-%d", "$amount", "day", "paidAt", "Asia/Ho_Chi_Minh"),
  ]);

  return {
    revenueByDay,
    revenueByWeek,
    revenueByMonth,
    platformFeeRevenue,
    completedOrderRevenue,
    depositRevenue,
    platformFeeByMonth,
    completedOrderRevenueByMonth,
    depositRevenueByMonth,
    collectedPaymentRevenue,
    refundedRevenue,
    netCollectedPaymentRevenue: collectedPaymentRevenue - refundedRevenue,
    providerNetRevenue,
    cashCompletedRevenue,
    onlineCompletedRevenue,
    providerNetRevenueByMonth,
    collectedPaymentByDay,
  };
};

export const getAdminOrders = async (query: DashboardQuery) => {
  const orderMatch = baseOrderMatch(query);
  const [ordersByStatus, ordersByServiceCategory, ordersByMonth, totals] = await Promise.all([
    Order.aggregate([
      { $match: orderMatch },
      { $group: { _id: "$status", count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, status: "$_id", count: 1 } },
    ]),
    Order.aggregate([
      { $match: orderMatch },
      {
        $lookup: {
          from: "services",
          localField: "serviceId",
          foreignField: "_id",
          as: "service",
        },
      },
      { $unwind: { path: "$service", preserveNullAndEmptyArrays: true } },
      {
        $lookup: {
          from: "categories",
          localField: "service.categoryId",
          foreignField: "_id",
          as: "category",
        },
      },
      { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },
      {
        $group: {
          _id: "$category._id",
          categoryId: { $first: "$category._id" },
          categoryName: { $first: { $ifNull: ["$category.name", "Chưa phân loại"] } },
          count: { $sum: 1 },
        },
      },
      { $sort: { count: -1 } },
      { $project: { _id: 0, categoryId: 1, categoryName: 1, count: 1 } },
    ]),
    seriesAggregate(Order, orderMatch, "%Y-%m", { $literal: 1 }, "month"),
    Order.aggregate([
      { $match: orderMatch },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          completed: { $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] } },
          cancelled: { $sum: { $cond: [{ $eq: ["$status", "cancelled"] }, 1, 0] } },
        },
      },
    ]),
  ]);

  const total = totals[0]?.total || 0;
  const completed = totals[0]?.completed || 0;
  const cancelled = totals[0]?.cancelled || 0;

  return {
    ordersByStatus,
    ordersByServiceCategory,
    ordersByMonth: ordersByMonth.map((row) => ({
      month: (row as any).month,
      count: row.amount,
    })),
    completionRate: total ? completed / total : 0,
    cancellationRate: total ? cancelled / total : 0,
  };
};

export const getAdminProviders = async (query: DashboardQuery) => {
  const providerMatch = { isDeleted: false };
  const transactionMatch = {
    ...providerSettlementMatch(query),
  };
  const completedOrderMatch = {
    ...baseOrderMatch(query),
    status: "completed",
    providerId: { $ne: null },
  };

  const [
    totalProviders,
    activeProviders,
    onlineProviders,
    averageRating,
    topProvidersByRevenue,
    topProvidersByCompletedOrders,
  ] = await Promise.all([
    Provider.countDocuments(providerMatch),
    Provider.aggregate([
      { $match: providerMatch },
      {
        $lookup: {
          from: "users",
          localField: "userId",
          foreignField: "_id",
          as: "user",
        },
      },
      { $unwind: "$user" },
      { $match: { "user.status": "active", "user.isDeleted": false } },
      { $count: "total" },
    ]),
    Provider.countDocuments({ ...providerMatch, availabilityStatus: "online" }),
    Provider.aggregate([
      { $match: providerMatch },
      { $group: { _id: null, averageRating: { $avg: "$averageRating" } } },
    ]),
    WalletTransaction.aggregate([
      { $match: transactionMatch },
      {
        $group: {
          _id: "$userId",
          revenue: { $sum: providerNetEarningExpression },
        },
      },
      { $sort: { revenue: -1 } },
      { $limit: query.topLimit },
      {
        $lookup: {
          from: "providers",
          localField: "_id",
          foreignField: "userId",
          as: "provider",
        },
      },
      { $unwind: "$provider" },
      {
        $lookup: {
          from: "users",
          localField: "_id",
          foreignField: "_id",
          as: "user",
        },
      },
      { $unwind: { path: "$user", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          _id: 0,
          providerId: "$provider._id",
          userId: "$_id",
          fullName: "$user.fullName",
          email: "$user.email",
          revenue: 1,
          averageRating: "$provider.averageRating",
          completedOrders: "$provider.totalCompletedOrders",
        },
      },
    ]),
    Order.aggregate([
      { $match: completedOrderMatch },
      { $group: { _id: "$providerId", completedOrders: { $sum: 1 } } },
      { $sort: { completedOrders: -1 } },
      { $limit: query.topLimit },
      {
        $lookup: {
          from: "providers",
          localField: "_id",
          foreignField: "_id",
          as: "provider",
        },
      },
      { $unwind: "$provider" },
      {
        $lookup: {
          from: "users",
          localField: "provider.userId",
          foreignField: "_id",
          as: "user",
        },
      },
      { $unwind: { path: "$user", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          _id: 0,
          providerId: "$_id",
          userId: "$provider.userId",
          fullName: "$user.fullName",
          email: "$user.email",
          completedOrders: 1,
          averageRating: "$provider.averageRating",
        },
      },
    ]),
  ]);

  return {
    totalProviders,
    activeProviders: activeProviders[0]?.total || 0,
    onlineProviders,
    averageProviderRating: averageRating[0]?.averageRating || 0,
    topProvidersByRevenue,
    topProvidersByCompletedOrders,
  };
};

export const getProviderOverview = async (user: RequestUser, query: DashboardQuery) => {
  const provider = await getProviderForUser(user.id);
  const providerUserId = new Types.ObjectId(user.id);
  const providerDateQuery = query.fromDate || query.toDate ? query : { ...query, ...currentMonthQuery() };

  const [wallet, monthlyEarnings, completedOrders, pendingWithdrawals] = await Promise.all([
    Wallet.findOne({ userId: providerUserId, isDeleted: false }),
    Order.aggregate<{ total: number }>([
      ...providerIncomeStages(provider._id, providerUserId, providerDateQuery),
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]),
    Order.countDocuments({
      ...baseOrderMatch(query),
      providerId: provider._id,
      status: "completed",
    }),
    WithdrawRequest.aggregate([
      {
        $match: {
          ...baseWithdrawalMatch(query),
          userId: providerUserId,
          status: "pending",
        },
      },
      { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: "$amount" } } },
    ]),
  ]);

  return {
    walletBalance: wallet?.balance || 0,
    pendingBalance: wallet?.pendingBalance || 0,
    monthlyEarnings: monthlyEarnings[0]?.total ?? 0,
    completedOrders,
    averageRating: provider.averageRating || 0,
    availabilityStatus: provider.availabilityStatus || "offline",
    pendingWithdrawals: pendingWithdrawals[0]?.count || 0,
    pendingWithdrawalAmount: pendingWithdrawals[0]?.amount || 0,
  };
};

export const updateProviderAvailability = async (
  user: RequestUser,
  availabilityStatus: "online" | "offline" | "busy",
) => {
  const provider = await getProviderForUser(user.id);
  if (provider.availabilityStatus === "busy" && availabilityStatus !== "busy") {
    throw new AppError("Bạn đang có công việc cần xử lý. Chưa thể đổi trạng thái nhận việc.", 409);
  }
  const updated = await Provider.findOneAndUpdate(
    { _id: provider._id, isDeleted: false, availabilityStatus: provider.availabilityStatus === "offline"
      ? { $in: ["offline", null] } : provider.availabilityStatus },
    { $set: { availabilityStatus } },
    { new: true, runValidators: true },
  ).lean();
  if (!updated) throw new AppError("Trạng thái nhận việc vừa thay đổi. Vui lòng kiểm tra lại.", 409);
  emitToUser(user.id, "provider:availability", { availabilityStatus: updated.availabilityStatus });

  return {
    availabilityStatus: updated.availabilityStatus,
  };
};

export const getProviderEarnings = async (user: RequestUser, query: DashboardQuery) => {
  const provider = await getProviderForUser(user.id);
  const providerUserId = new Types.ObjectId(user.id);
  const skip = (query.page - 1) * query.limit;
  const sortDirection = query.sortOrder === "asc" ? 1 : -1;
  const [report] = await Order.aggregate([
    ...providerIncomeStages(provider._id, providerUserId, query),
    { $facet: {
      byDay: providerEarningSeries("%Y-%m-%d", "day"),
      byWeek: providerEarningSeries("%G-W%V", "week"),
      byMonth: providerEarningSeries("%Y-%m", "month"),
      totals: [{ $group: {
        _id: null,
        count: { $sum: 1 },
        amount: { $sum: "$amount" },
        grossAmount: { $sum: "$metadata.grossAmount" },
        directAmount: { $sum: "$metadata.directAmount" },
      } }],
      items: [
        { $sort: { createdAt: sortDirection, _id: sortDirection } },
        { $skip: skip },
        { $limit: query.limit },
        { $lookup: { from: Service.collection.name, localField: "serviceId", foreignField: "_id",
          pipeline: [{ $project: { name: 1 } }], as: "service" } },
        { $set: { "metadata.serviceName": { $first: "$service.name" } } },
        { $project: {
          _id: 0, id: "$_id", relatedOrderId: 1, amount: 1, metadata: 1, createdAt: 1,
          type: { $literal: "provider_earning" }, direction: { $literal: "in" }, status: { $literal: "success" },
        } },
      ],
    } },
  ]);
  const total = report?.totals[0]?.count ?? 0;

  return {
    earningsByDay: report?.byDay ?? [],
    earningsByWeek: report?.byWeek ?? [],
    earningsByMonth: report?.byMonth ?? [],
    completedOrders: {
      count: total,
      directAmount: report?.totals[0]?.directAmount ?? 0,
      amount: report?.totals[0]?.amount ?? 0,
      grossAmount: report?.totals[0]?.grossAmount ?? 0,
    },
    recentTransactions: {
      items: report?.items ?? [],
      pagination: pagination(query.page, query.limit, total),
    },
  };
};
