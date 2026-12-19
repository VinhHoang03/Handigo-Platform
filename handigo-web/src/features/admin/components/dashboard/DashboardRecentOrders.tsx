import { useEffect, useState } from 'react';
import { ChevronRight, ImageOff, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AsyncState } from '@/components/common/AsyncState';
import { ReliableImage } from '@/components/common/ReliableImage';
import { chartMoney, chartNumber } from '@/components/common/chart';
import { getOrderStatusMeta } from '@/utils/orderStatus';
import { getErrorMessage } from '@/utils/apiError';
import { adminDashboardApi } from '../../api/adminDashboard.api';
import type { AdminRecentOrders } from '../../types/adminDashboard.types';
import { AdminFeedbackDetailModal } from '../feedback/AdminFeedbackDetailModal';
import { chip, dateFormat, timeFormat } from '../orders/order-table-columns';

function RecentOrderRows({ items, onOpen }: { items: AdminRecentOrders['items']; onOpen: (id: string) => void }) {
  return <ul className="divide-y divide-outline-variant/25">
    {items.map(item => {
      const status = getOrderStatusMeta(item.status);
      const image = item.serviceId?.coverImage || item.serviceId?.image;
      const created = new Date(item.createdAt);
      return <li key={item._id}>
        <button type="button" onClick={() => onOpen(item._id)} className="flex min-h-20 w-full items-center gap-3 rounded-lg py-3 text-left hover:bg-surface-container-low focus-visible:outline-2 focus-visible:outline-primary min-[80rem]:min-h-18 min-[80rem]:py-1.5">
          {image
            ? <ReliableImage src={image} alt="" className="size-12 shrink-0 rounded-xl border border-outline-variant/30 object-cover" />
            : <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-xl bg-surface-container text-on-surface-variant"><ImageOff size={18} /></span>}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold" title={item.serviceId?.name}>{item.serviceId?.name || 'Dịch vụ không còn tồn tại'}</span>
            <span className="mt-1 block truncate font-mono text-xs text-on-surface-variant">{item.orderCode}</span>
            <span className="mt-1 block text-xs tabular-nums text-on-surface-variant">{chartMoney.format(item.pricing.totalPaidAmount)}</span>
          </span>
          <span className="flex shrink-0 flex-col items-end gap-1.5 text-right min-[80rem]:gap-1">
            {chip(status.tone, status.label)}
            <time dateTime={item.createdAt} className="block tabular-nums">
              <span className="block text-sm font-semibold">{timeFormat.format(created)}</span>
              <span className="block text-xs text-on-surface-variant">{dateFormat.format(created)}</span>
            </time>
          </span>
        </button>
      </li>;
    })}
  </ul>;
}

export function DashboardRecentOrders() {
  const [data, setData] = useState<AdminRecentOrders | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [orderId, setOrderId] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    let inFlight = false;
    const load = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        setLoading(true);
        setError('');
        const value = await adminDashboardApi.recentOrders({ page: 1, limit: 5 });
        if (active) setData(value);
      } catch (cause) {
        if (active) setError(getErrorMessage(cause, 'Không thể tải đơn hàng mới. Vui lòng làm mới.'));
      } finally {
        inFlight = false;
        if (active) setLoading(false);
      }
    };
    void load();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 60_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [attempt]);
  const reload = () => setAttempt(value => value + 1);
  return <>
    <article className="flex min-w-0 flex-col rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-4 sm:p-5 min-[80rem]:overflow-y-auto">
      <header className="mb-2 flex shrink-0 items-start justify-between gap-2">
        <h2 className="text-base font-bold">Đơn hàng mới tạo gần đây</h2>
        <button type="button" disabled={loading} onClick={reload} aria-label="Làm mới đơn hàng mới tạo" className="grid size-10 shrink-0 place-items-center rounded-xl text-on-surface-variant hover:bg-surface-container focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-40"><RefreshCw size={16} aria-hidden="true" className={loading ? 'animate-spin motion-reduce:animate-none' : ''} /></button>
      </header>
      <p className="mb-2 shrink-0 text-xs text-on-surface-variant">Mới nhất toàn hệ thống · cập nhật mỗi phút</p>
      <div className="min-[80rem]:min-h-16 min-[80rem]:flex-1 min-[80rem]:overflow-y-auto">
        <AsyncState loading={loading && !data} error={error} empty={!data?.items.length} emptyMessage="Chưa có đơn hàng trong hệ thống." onRetry={reload}>
          <RecentOrderRows items={data?.items.slice(0, 5) ?? []} onOpen={setOrderId} />
        </AsyncState>
      </div>
      <Link to="/admin/orders" className="mt-3 flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-xl text-sm font-semibold text-primary hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-primary">
        Xem tất cả đơn hàng{!!data?.pagination.total && ` (${chartNumber.format(data.pagination.total)})`}<ChevronRight size={16} aria-hidden="true" />
      </Link>
    </article>
    {orderId && <AdminFeedbackDetailModal orderId={orderId} onClose={() => setOrderId(null)} />}
  </>;
}
