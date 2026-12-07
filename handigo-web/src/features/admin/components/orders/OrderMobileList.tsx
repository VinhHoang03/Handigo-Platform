import { ChevronRight, ImageOff } from "lucide-react";
import { ReliableImage } from "@/components/common/ReliableImage";
import { chartMoney } from "@/components/common/chart";
import { getOrderStatusMeta } from "@/utils/orderStatus";
import type { AdminOrderListItem } from "../../types/adminOrders.types";
import { ORDER_PAYMENT_STATUS_LABELS, PAYMENT_STATUS_TONES, chip, dateFormat, timeFormat } from "./order-table-columns";

/** Danh sách thẻ cho màn hình hẹp, thay cho bảng phải cuộn ngang. */
export function OrderMobileList({ items, onOpen }: { items: AdminOrderListItem[]; onOpen: (id: string) => void }) {
  return (
    <ul className="space-y-3">
      {items.map((order) => {
        const image = order.serviceId?.coverImage || order.serviceId?.image;
        const status = getOrderStatusMeta(order.status);
        const created = new Date(order.createdAt);
        return (
          <li key={order._id}>
            <button
              type="button"
              onClick={() => onOpen(order._id)}
              className="w-full rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-4 text-left hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <span className="flex items-start gap-3">
                {image
                  ? <ReliableImage src={image} alt="" className="size-14 shrink-0 rounded-xl border border-outline-variant/30 object-cover" />
                  : <span aria-hidden="true" className="grid size-14 shrink-0 place-items-center rounded-xl bg-surface-container text-on-surface-variant"><ImageOff size={20} /></span>}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{order.serviceId?.name || "Dịch vụ không còn tồn tại"}</span>
                  <span className="mt-1 block font-mono text-xs text-on-surface-variant">{order.orderCode}</span>
                  <span className="mt-1 block text-xs text-on-surface-variant">Khách: {order.customerId?.fullName || "Không còn khả dụng"}</span>
                  <span className="mt-1 block text-xs text-on-surface-variant">Thợ: {order.providerId?.userId?.fullName || "Chưa có thợ"}</span>
                </span>
                <ChevronRight size={18} aria-hidden="true" className="mt-1 shrink-0 text-on-surface-variant" />
              </span>
              <span className="mt-3 flex flex-wrap items-center gap-2">
                {chip(status.tone, status.label)}
                {chip(PAYMENT_STATUS_TONES[order.paymentStatus] ?? "neutral", ORDER_PAYMENT_STATUS_LABELS[order.paymentStatus] ?? order.paymentStatus)}
              </span>
              <span className="mt-3 flex items-end justify-between gap-3 border-t border-outline-variant/30 pt-3">
                <time dateTime={order.createdAt} className="text-xs text-on-surface-variant tabular-nums">
                  <span className="font-semibold text-on-surface">{timeFormat.format(created)}</span> · {dateFormat.format(created)}
                </time>
                <span className="text-base font-bold tabular-nums">{chartMoney.format(order.pricing?.totalPaidAmount ?? 0)}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
