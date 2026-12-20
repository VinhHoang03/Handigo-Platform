import { Order, type IOrder } from "../models/order.model";
import { OrderStatus } from "../models/orderStatus.model";
import { Refund } from "../models/refund.model";
import { RepairQuotation } from "../models/repairQuotation.model";
import { Service } from "../models/service.model";
import { Category } from "../models/category.model";

export function customerAmounts(
  order: Pick<IOrder, "status" | "paymentStatus" | "pricing" | "inspectionRequired">,
  quotation: number | undefined,
  refunded: number,
) {
  const { status, paymentStatus, pricing, inspectionRequired } = order;
  if (status !== "completed" || !["paid", "partially_paid"].includes(paymentStatus)) {
    return { spent: 0, saved: 0 };
  }
  // Báo giá cuối đã bao gồm tiền cọc. Khi chưa trả hết chỉ tính phần đã thu.
  const paid = inspectionRequired && paymentStatus === "paid"
    ? quotation ?? pricing.totalPaidAmount : pricing.totalPaidAmount;
  return {
    spent: Math.max(0, paid - refunded),
    saved: (pricing.promotionDiscountAmount ?? 0) + (pricing.voucherDiscountAmount ?? 0),
  };
}

export async function loadCustomerDashboard(customerId: string) {
  const orders = await Order.find({ customerId, isDeleted: false })
    .sort({ createdAt: -1 })
    .select("serviceId status createdAt updatedAt scheduledAt bookingStatus paymentStatus pricing inspectionRequired currentQuotationId")
    .lean();
  if (!orders.length) return [];
  const completed = orders.filter(order => order.status === "completed");
  const orderIds = completed.map(order => order._id);
  const [services, events, quotations, refunds] = await Promise.all([
    Service.find({ _id: { $in: orders.map(order => order.serviceId) } })
      .select("name categoryId")
      .populate<{ categoryId: { name: string } | null }>({ path: "categoryId", model: Category, select: "name" })
      .lean(),
    OrderStatus.find({ orderId: { $in: orderIds }, status: "completed", isDeleted: false })
      .select("orderId createdAt").sort({ createdAt: 1 }).lean(),
    RepairQuotation.find({ customerId, _id: { $in: completed.map(order => order.currentQuotationId).filter(id => id != null) } })
      .select("finalAmount").lean(),
    Refund.find({ customerId, orderId: { $in: orderIds }, status: "succeeded", isDeleted: false })
      .select("orderId amount").lean(),
  ]);
  const catalog = new Map(services.map(service => [String(service._id), service]));
  const times = new Map(events.map(event => [String(event.orderId), event.createdAt]));
  const prices = new Map(quotations.map(item => [String(item._id), item.finalAmount]));
  const returned = new Map<string, number>();
  for (const refund of refunds) {
    const id = String(refund.orderId);
    returned.set(id, (returned.get(id) ?? 0) + refund.amount);
  }
  return orders.map(order => {
    const id = String(order._id);
    const service = catalog.get(String(order.serviceId));
    return {
      id, service: service?.name ?? "Dịch vụ", category: service?.categoryId?.name ?? "Khác",
      status: order.status, createdAt: order.createdAt,
      completedAt: order.status === "completed" ? times.get(id) ?? order.updatedAt : null,
      scheduledAt: ["created", "accepted"].includes(order.status)
        && !["expired", "rejected"].includes(order.bookingStatus) ? order.scheduledAt ?? null : null,
      ...customerAmounts(order, prices.get(String(order.currentQuotationId)), returned.get(id) ?? 0),
    };
  });
}
