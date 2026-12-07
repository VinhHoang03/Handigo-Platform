import { Types } from "mongoose";
import { Order } from "../models/order.model";
import User from "../models/user.model";
import { serviceImageResponse } from "../utils/serviceImageResponse";

export interface AdminOrderListQuery {
  page: number;
  limit: number;
  keyword?: string;
  status?: "created" | "accepted" | "in_progress" | "completed" | "cancelled";
  paymentStatus?: "unpaid" | "partially_paid" | "paid" | "refunded";
  paymentMethod?: "wallet" | "bank" | "cash";
  orderType?: "normal" | "urgent" | "scheduled" | "recurring";
  /** Lọc theo hạng mục (ServiceOption) có trong đơn. */
  optionId?: string;
  /** Ngày dạng YYYY-MM-DD theo giờ Việt Nam (UTC+7), gồm cả hai đầu. */
  fromDate?: string;
  toDate?: string;
}

const escapeRegex = (value: string) => value.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&");

type FacetKey = "status" | "paymentStatus" | "paymentMethod" | "orderType" | "optionId";

/** Dựng bộ lọc; `skip` bỏ qua đúng một điều kiện để đếm số đơn cho từng giá trị của chính bộ lọc đó. */
const createFilterBuilder = async (query: AdminOrderListQuery) => {
  const { keyword, fromDate, toDate } = query;
  let keywordClause: Record<string, unknown> | null = null;
  if (keyword) {
    const regex = new RegExp(escapeRegex(keyword), "i");
    const customers = await User.find({ isDeleted: false, $or: [{ fullName: regex }, { phone: regex }] })
      .select("_id").limit(200).lean();
    keywordClause = { $or: [{ orderCode: regex }, { customerId: { $in: customers.map((user) => user._id) } }] };
  }
  return (skip?: FacetKey) => {
    const filter: Record<string, unknown> = { isDeleted: false, ...(keywordClause ?? {}) };
    if (query.status && skip !== "status") filter.status = query.status;
    if (query.paymentStatus && skip !== "paymentStatus") filter.paymentStatus = query.paymentStatus;
    if (query.paymentMethod && skip !== "paymentMethod") filter.paymentMethod = query.paymentMethod;
    if (query.orderType && skip !== "orderType") filter.orderType = query.orderType;
    if (query.optionId && skip !== "optionId") filter["selectedOptionsSnapshot.optionId"] = new Types.ObjectId(query.optionId);
    if (fromDate || toDate) {
      filter.createdAt = {
        ...(fromDate ? { $gte: new Date(`${fromDate}T00:00:00+07:00`) } : {}),
        ...(toDate ? { $lte: new Date(`${toDate}T23:59:59.999+07:00`) } : {}),
      };
    }
    return filter;
  };
};

/** Danh sách đơn hàng toàn hệ thống cho admin, có lọc và phân trang. */
export const listAdminOrders = async (query: AdminOrderListQuery) => {
  const { page, limit } = query;
  const filter = (await createFilterBuilder(query))();
  const [items, total] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit)
      .select("orderCode serviceId customerId providerId orderType scheduledAt status paymentMethod paymentStatus pricing.totalPaidAmount createdAt")
      .populate({ path: "serviceId", select: "name image coverImage", match: { isDeleted: false }, transform: serviceImageResponse })
      .populate({ path: "customerId", select: "fullName phone", match: { isDeleted: false } })
      .populate({ path: "providerId", select: "userId", populate: { path: "userId", select: "fullName" } })
      .lean(),
    Order.countDocuments(filter),
  ]);
  return { items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
};

/**
 * Số đơn theo từng giá trị của mỗi bộ lọc, tính trên các đơn khớp mọi bộ lọc còn lại
 * (bỏ qua chính bộ lọc đang đếm) để giá trị đã chọn vẫn thấy các lựa chọn khác.
 */
export const getAdminOrderFacets = async (query: AdminOrderListQuery) => {
  const filterFor = await createFilterBuilder(query);
  const countBy = async (key: Exclude<FacetKey, "optionId">) => {
    const rows = await Order.aggregate<{ _id: string; count: number }>([
      { $match: filterFor(key) },
      { $group: { _id: `$${key}`, count: { $sum: 1 } } },
    ]);
    return Object.fromEntries(rows.map((row) => [row._id, row.count])) as Record<string, number>;
  };
  const [status, paymentStatus, paymentMethod, orderType, optionRows] = await Promise.all([
    countBy("status"),
    countBy("paymentStatus"),
    countBy("paymentMethod"),
    countBy("orderType"),
    Order.aggregate<{ _id: Types.ObjectId; name: string; count: number }>([
      { $match: filterFor("optionId") },
      { $unwind: "$selectedOptionsSnapshot" },
      { $match: { "selectedOptionsSnapshot.optionId": { $ne: null } } },
      { $group: { _id: "$selectedOptionsSnapshot.optionId", name: { $first: "$selectedOptionsSnapshot.name" }, count: { $sum: 1 } } },
      { $sort: { name: 1 } },
      { $limit: 200 },
    ]),
  ]);
  return {
    status, paymentStatus, paymentMethod, orderType,
    options: optionRows.map((row) => ({ optionId: String(row._id), name: row.name, count: row.count })),
  };
};
