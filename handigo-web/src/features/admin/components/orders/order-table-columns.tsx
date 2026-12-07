import { ChevronRight, ImageOff } from "lucide-react";
import type { DataTableColumn } from "@/components/common/dashboard/DataTable";
import { ReliableImage } from "@/components/common/ReliableImage";
import { chartMoney } from "@/components/common/chart";
import { getOrderStatusMeta } from "@/utils/orderStatus";
import { toneChipClasses, type StatusTone } from "@/utils/statusTone";
import type {
  AdminOrderListItem,
  AdminOrderPaymentMethod,
  AdminOrderPaymentStatus,
} from "../../types/adminOrders.types";

export const ORDER_PAYMENT_STATUS_LABELS: Record<AdminOrderPaymentStatus, string> = {
  unpaid: "Chưa thanh toán",
  partially_paid: "Đã đặt cọc",
  paid: "Đã thanh toán",
  refunded: "Đã hoàn tiền",
};

export const ORDER_PAYMENT_METHOD_LABELS: Record<AdminOrderPaymentMethod, string> = {
  wallet: "Ví",
  bank: "Chuyển khoản",
  cash: "Tiền mặt",
};

export const ORDER_TYPE_LABELS: Record<AdminOrderListItem["orderType"], string> = {
  normal: "Thực hiện sớm nhất",
  urgent: "Khẩn cấp",
  scheduled: "Theo lịch hẹn",
  recurring: "Định kỳ",
};

export const PAYMENT_STATUS_TONES: Record<AdminOrderPaymentStatus, StatusTone> = {
  unpaid: "warning",
  partially_paid: "info",
  paid: "success",
  refunded: "neutral",
};

export const timeFormat = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" });
export const dateFormat = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric" });

export const chip = (tone: StatusTone, label: string) => (
  <span className={`inline-flex whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold ${toneChipClasses[tone]}`}>{label}</span>
);

// Bấm vào dòng sẽ mở modal chi tiết nên không cần cột thao tác riêng.
export const buildOrderTableColumns = (): Array<DataTableColumn<AdminOrderListItem>> => [
  {
    key: "service",
    header: "Dịch vụ",
    className: "max-w-[18rem]",
    render: (order) => {
      const image = order.serviceId?.coverImage || order.serviceId?.image;
      return (
        <div className="flex min-w-0 items-center gap-3">
          {image
            ? <ReliableImage src={image} alt="" className="size-14 shrink-0 rounded-xl border border-outline-variant/30 object-cover" />
            : <span aria-hidden="true" className="grid size-14 shrink-0 place-items-center rounded-xl bg-surface-container text-on-surface-variant"><ImageOff size={20} /></span>}
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold" title={order.serviceId?.name}>{order.serviceId?.name || "Dịch vụ không còn tồn tại"}</p>
            <p className="mt-1 font-mono text-xs text-on-surface-variant">{order.orderCode}</p>
          </div>
        </div>
      );
    },
  },
  {
    key: "people",
    header: "Khách / Thợ",
    className: "max-w-[14rem] text-sm",
    render: (order) => (
      <>
        <p className="font-semibold">{order.customerId?.fullName || "Khách không còn khả dụng"}</p>
        <p className="mt-1 text-xs text-on-surface-variant">Thợ: {order.providerId?.userId?.fullName || "Chưa có thợ"}</p>
      </>
    ),
  },
  {
    key: "amount",
    header: "Tổng tiền",
    className: "whitespace-nowrap text-right font-bold tabular-nums",
    render: (order) => chartMoney.format(order.pricing?.totalPaidAmount ?? 0),
  },
  {
    key: "payment",
    header: "Trạng thái thanh toán",
    className: "whitespace-nowrap",
    render: (order) => chip(PAYMENT_STATUS_TONES[order.paymentStatus] ?? "neutral", ORDER_PAYMENT_STATUS_LABELS[order.paymentStatus] ?? order.paymentStatus),
  },
  {
    key: "status",
    header: "Trạng thái đơn",
    className: "whitespace-nowrap",
    render: (order) => {
      const status = getOrderStatusMeta(order.status);
      return chip(status.tone, status.label);
    },
  },
  {
    key: "createdAt",
    header: "Ngày tạo",
    className: "whitespace-nowrap tabular-nums",
    render: (order) => {
      const created = new Date(order.createdAt);
      return (
        <time dateTime={order.createdAt} className="block">
          <span className="block text-sm font-semibold">{timeFormat.format(created)}</span>
          <span className="block text-xs text-on-surface-variant">{dateFormat.format(created)}</span>
        </time>
      );
    },
  },
  {
    key: "open",
    header: <span className="sr-only">Mở chi tiết</span>,
    className: "w-10 pr-4 text-on-surface-variant",
    render: () => <ChevronRight size={18} aria-hidden="true" className="transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />,
  },
];
