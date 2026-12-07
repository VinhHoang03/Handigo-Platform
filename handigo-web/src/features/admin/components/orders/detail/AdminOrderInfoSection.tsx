import { CalendarDays, Clock3, ClipboardList } from 'lucide-react';
import { PaymentSummaryCard } from '@/features/provider/components/orders/PaymentSummaryCard';
import { formatDateTime, formatMoney } from '@/features/provider/utils/providerOrder.utils';
import { getPaymentStatusLabel } from '@/features/provider/utils/providerOrderDetailLabels';
import { toneOutlineClasses, type StatusTone } from '@/utils/statusTone';
import type { Order } from '@/types/booking';
import type { QuotationDetail } from '@/features/provider/types/providerOrder.types';
import { AdminEvidenceImages } from './AdminEvidenceImages';

const OPTION_TYPE_LABELS: Record<string, string> = {
  room_count: 'Số phòng',
  area_size: 'Diện tích',
  package: 'Gói dịch vụ',
  add_on: 'Dịch vụ thêm',
  other: 'Khác',
};

/** Thông tin đơn: mã, dịch vụ, lịch, yêu cầu của khách và thanh toán trong một thẻ, tách vùng bằng nền. */
export function AdminOrderInfoSection({ order, quotation, status }: {
  order: Order;
  quotation: QuotationDetail | null;
  status: { label: string; tone: StatusTone };
}) {
  const snapshot = order.selectedOptionsSnapshot ?? [];
  // Dịch vụ giá chung lưu cả dịch vụ như một dòng không có optionId; đó không phải tùy chọn khách chọn.
  const options = snapshot.filter((item) => item.optionId);
  const serviceQuantity = snapshot.find((item) => !item.optionId)?.quantity ?? 1;
  return <section className="min-w-0 rounded-3xl border border-outline-variant/30 bg-surface-container-lowest p-4 sm:p-6">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="font-mono text-xs font-semibold text-primary">{order.orderCode}</p>
        <h3 className="mt-1 break-words text-xl font-bold">{order.serviceId?.name || 'Chi tiết đơn dịch vụ'}</h3>
        <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm text-on-surface-variant">
          <p className="flex items-center gap-2"><Clock3 size={16} aria-hidden="true" className="shrink-0 text-primary" />Ngày đặt: {formatDateTime(order.createdAt)}</p>
          <p className="flex items-center gap-2"><CalendarDays size={16} aria-hidden="true" className="shrink-0 text-primary" />Lịch thực hiện: {formatDateTime(order.scheduledAt || order.createdAt)}</p>
        </div>
      </div>
      <span className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${toneOutlineClasses[status.tone]}`}>{status.label}</span>
    </header>
    <div className="mt-5 space-y-5 border-t border-outline-variant/30 pt-5">
      <div className="min-w-0 space-y-4">
        <h4 className="flex items-center gap-2 font-bold"><ClipboardList size={20} aria-hidden="true" className="text-primary" />Yêu cầu của khách</h4>
        <p className="whitespace-pre-wrap break-words text-sm leading-6">{order.problemDescription?.trim() || 'Khách hàng chưa cung cấp mô tả tình trạng.'}</p>
        {options.length > 0 ? <div>
          <p className="mb-2 text-xs font-semibold text-on-surface-variant">Hạng mục đã chọn ({options.length})</p>
          <ul className="divide-y divide-outline-variant/25 rounded-2xl border border-outline-variant/30">
            {options.map((option, index) => {
              const quantity = option.quantity ?? 1;
              return <li key={`${option.optionId}-${index}`} className="flex items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="break-words text-sm font-semibold">{option.name}</p>
                  <p className="mt-0.5 text-xs text-on-surface-variant">{OPTION_TYPE_LABELS[option.optionType] ?? 'Khác'}{quantity > 1 ? ` · Số lượng: ${quantity}` : ''}</p>
                </div>
                {option.price > 0 && <p className="shrink-0 text-right text-sm font-semibold tabular-nums">{formatMoney(option.subtotal ?? option.price * quantity)}</p>}
              </li>;
            })}
          </ul>
        </div> : serviceQuantity > 1 && <p className="text-sm"><span className="text-on-surface-variant">Số lượng: </span><span className="font-semibold">{serviceQuantity}</span></p>}
        <div className="max-w-[24rem]"><AdminEvidenceImages images={order.customerAttachments} label="Ảnh mô tả yêu cầu" /></div>
      </div>
      <PaymentSummaryCard embedded order={order} paymentStatus={getPaymentStatusLabel(order)} quotation={quotation} />
    </div>
  </section>;
}
