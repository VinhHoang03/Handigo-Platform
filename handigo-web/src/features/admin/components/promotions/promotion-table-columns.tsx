import type { DataTableColumn } from "@/components/common/dashboard/DataTable";
import { StatusBadge } from "@/components/common/StatusBadge";
import type { Voucher } from "../../types/voucher.types";
import { dateTime, discountText, money, statusValue } from "./promotion-format";
import { ChevronDown, PauseCircle, Pencil, PlayCircle, Trash2 } from "lucide-react";

interface VoucherColumnHandlers {
  onEdit: (voucher: Voucher) => void;
  onToggle: (voucher: Voucher) => void;
  onDelete: (voucher: Voucher) => void;
}

const actionClass = "grid size-10 place-items-center rounded-lg focus-visible:outline-2 focus-visible:outline-primary";

/** Cột bảng voucher — trang truyền các callback hành động để dựng cột cuối. */
export const buildVoucherColumns = ({
  onEdit,
  onToggle,
  onDelete,
}: VoucherColumnHandlers): Array<DataTableColumn<Voucher>> => [
  {
    key: "voucher",
    header: "Mã giảm giá",
    className: "md:w-[26%]",
    render: (voucher) => (
      <div className="min-w-0 max-w-[28rem]">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <code className="break-all text-sm font-bold text-primary">{voucher.code}</code>
          {voucher.ownerId && <span className="text-xs font-medium text-on-surface-variant">Mã đổi điểm</span>}
        </div>
        <p className="mt-1 break-words text-sm font-medium text-on-surface">{voucher.name}</p>
        {voucher.description || voucher.ownerId || voucher.reservedOrderId ? (
          <details className="group/details mt-1">
            <summary className="flex min-h-8 w-fit cursor-pointer list-none items-center gap-1 rounded text-xs font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
              Chi tiết <ChevronDown size={14} aria-hidden="true" className="group-open/details:rotate-180" />
            </summary>
            <div className="space-y-1 break-words py-1 text-xs leading-5 text-on-surface-variant">
              {voucher.description && <p className="whitespace-pre-line">{voucher.description}</p>}
              {voucher.ownerId && <p>Khách hàng <span className="break-all">{voucher.ownerId}</span></p>}
              {voucher.reservedOrderId && <p>Đơn giữ mã <span className="break-all">{voucher.reservedOrderId}</span></p>}
            </div>
          </details>
        ) : null}
      </div>
    ),
  },
  {
    key: "discount",
    header: "Ưu đãi",
    className: "text-sm tabular-nums",
    render: (voucher) => (
      <div className="space-y-1">
        <p className="text-lg leading-none font-bold text-on-surface">{discountText(voucher)}</p>
        {voucher.discountType === "PERCENT" && voucher.maxDiscountAmount ? (
          <p className="text-xs text-on-surface-variant">Tối đa {money.format(voucher.maxDiscountAmount)}</p>
        ) : null}
        {voucher.minOrderAmount != null && voucher.minOrderAmount > 0 && (
          <p className="text-xs text-on-surface-variant">Đơn từ {money.format(voucher.minOrderAmount)}</p>
        )}
        {voucher.applicableOrderType && (
          <p className="text-xs text-on-surface-variant">
            {voucher.applicableOrderType === "variable_price" ? "Phí cọc đơn báo giá" : "Đơn giá cố định"}
          </p>
        )}
      </div>
    ),
  },
  {
    key: "usage",
    header: "Lượt dùng",
    className: "text-sm tabular-nums",
    render: (voucher) => (
      <>
        <p className="font-medium">
          {voucher.usedCount.toLocaleString("vi-VN")}{voucher.usageLimit == null ? "" : ` / ${voucher.usageLimit.toLocaleString("vi-VN")}`}
        </p>
        {(voucher.reservedCount ?? 0) > 0 && <p className="mt-1 text-xs text-on-surface-variant">Đang giữ {voucher.reservedCount}</p>}
      </>
    ),
  },
  {
    key: "dates",
    header: "Hiệu lực",
    className: "text-sm tabular-nums",
    render: (voucher) => (
      <>
        <time dateTime={voucher.startAt} className="block">{dateTime.format(new Date(voucher.startAt))}</time>
        <time dateTime={voucher.endAt} className="mt-1 block text-on-surface-variant">Đến {dateTime.format(new Date(voucher.endAt))}</time>
      </>
    ),
  },
  {
    key: "status",
    header: "Trạng thái",
    render: (voucher) => <StatusBadge value={statusValue(voucher)} />,
  },
  {
    key: "actions",
    header: "Thao tác",
    className: "text-right",
    render: (voucher) => (
      <div className="flex justify-end gap-1">
        {!voucher.ownerId && <button type="button"
          onClick={() => onEdit(voucher)}
          className={`${actionClass} text-primary hover:bg-primary/10`}
          title="Sửa mã giảm giá"
          aria-label={`Sửa mã ${voucher.code}`}
        >
          <Pencil aria-hidden="true" size={17} />
        </button>}
        <button type="button"
          onClick={() => onToggle(voucher)}
          className={`${actionClass} text-on-surface-variant hover:bg-surface-container-high`}
          title={voucher.isActive && voucher.status === "ACTIVE" ? "Tạm dừng mã" : "Bật mã"}
          aria-label={`${voucher.isActive && voucher.status === "ACTIVE" ? "Tạm dừng" : "Bật"} mã ${voucher.code}`}
        >
          {voucher.isActive && voucher.status === "ACTIVE" ? <PauseCircle aria-hidden="true" size={17} /> : <PlayCircle aria-hidden="true" size={17} />}
        </button>
        <button type="button"
          onClick={() => onDelete(voucher)}
          disabled={Boolean(voucher.ownerId && voucher.usedCount > 0)}
          title={voucher.ownerId && voucher.usedCount > 0 ? "Không thể xóa mã đổi điểm đã sử dụng" : "Xóa mã giảm giá"}
          className={`${actionClass} text-error hover:bg-error/10 disabled:cursor-not-allowed disabled:opacity-40`}
          aria-label={`Xóa mã ${voucher.code}`}
        >
          <Trash2 aria-hidden="true" size={17} />
        </button>
      </div>
    ),
  },
];
