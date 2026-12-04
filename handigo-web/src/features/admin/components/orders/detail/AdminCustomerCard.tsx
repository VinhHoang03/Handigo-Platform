import { MapPin, Phone, UserRound } from 'lucide-react';
import { InitialsAvatar } from '@/components/common/InitialsAvatar';
import { getCustomer, getOrderRecipient } from '@/features/provider/utils/providerOrder.utils';
import type { Order } from '@/types/booking';

export function AdminCustomerCard({ order, addressLine, orderType }: { order: Order; addressLine: string; orderType: string }) {
  const customer = getCustomer(order);
  const recipient = getOrderRecipient(order);
  const rows = [
    { icon: UserRound, label: 'Người liên hệ tại địa điểm', value: recipient.fullName },
    { icon: Phone, label: 'Số điện thoại liên hệ', value: recipient.phone.trim() || 'Chưa cập nhật' },
    { icon: MapPin, label: 'Địa chỉ thực hiện', value: addressLine || 'Chưa cập nhật' },
  ];
  return <section className="min-w-0 p-4 sm:p-6">
    <h3 className="flex items-center gap-2 font-bold"><UserRound size={20} aria-hidden="true" className="text-primary" />Khách hàng</h3>
    <div className="mt-4 flex items-center gap-3">
      <InitialsAvatar name={customer?.fullName || 'Khách hàng'} src={customer?.avatar} className="h-12 w-12 shrink-0" rounded="rounded-xl" />
      <div className="min-w-0">
        <p className="break-words font-semibold">{customer?.fullName || 'Khách hàng'}</p>
        <span className="mt-1 inline-flex rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">{orderType}</span>
      </div>
    </div>
    <dl className="mt-4 divide-y divide-outline-variant/25">
      {rows.map((row) => <div key={row.label} className="flex gap-3 py-3 first:pt-0 last:pb-0">
        <row.icon aria-hidden="true" size={18} className="mt-0.5 shrink-0 text-primary" />
        <div className="min-w-0">
          <dt className="text-xs text-on-surface-variant">{row.label}</dt>
          <dd className="mt-0.5 break-words text-sm font-semibold">{row.value}</dd>
        </div>
      </div>)}
    </dl>
  </section>;
}
