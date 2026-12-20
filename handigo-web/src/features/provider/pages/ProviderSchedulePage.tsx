import { useToastFeedback } from "@/components/common/Toast";
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { DashboardShell } from '@/components/common/DashboardShell';
import type { Order } from '@/types/booking';
import { providerOrderApi } from '../api/providerOrder.api';
import { getOrderStatusMeta } from '@/utils/orderStatus';
import { toneChipClasses } from '@/utils/statusTone';
import { formatProviderOrderAmount, getCustomer } from '../utils/providerOrder.utils';
import { dateKey, formatMoney, getOrderDate as orderDate } from '../components/home/providerHome.utils';
import { useProviderCalendarRevenue } from '../hooks/useProviderCalendarRevenue';
import { CalendarCheck, ChevronLeft, ChevronRight } from "lucide-react";

const formatDayRevenue = (amount: number) => {
  const unit = amount >= 1_000_000 ? 1_000_000 : amount >= 1_000 ? 1_000 : 1;
  const suffix = unit === 1_000_000 ? 'tr' : unit === 1_000 ? 'k' : 'đ';
  return `+${Number((amount / unit).toFixed(1))}${suffix}`;
};

const formatAddress = (order: Order) => {
  const address = order.addressId;
  return [address?.detailAddress, address?.ward, address?.district, address?.province]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(', ');
};

export default function ProviderSchedulePage() {
  const today = useMemo(() => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    return date;
  }, []);
  const [visibleMonth, setVisibleMonth] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [selectedDate, setSelectedDate] = useState(today);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useToastFeedback<string>('', "error");
  const revenue = useProviderCalendarRevenue(visibleMonth);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(async () => {
      try {
        const result = await providerOrderApi.getProviderOrders(1, 100);
        if (!cancelled) setOrders(result.items);
      } catch {
        if (!cancelled) setError('Không thể tải lịch làm việc.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    });
    return () => { cancelled = true; };
  }, [setError]);

  const ordersByDate = useMemo(() => orders.reduce<Record<string, Order[]>>((result, order) => {
    const key = dateKey(orderDate(order));
    result[key] = [...(result[key] || []), order];
    return result;
  }, {}), [orders]);

  const selectedOrders = ordersByDate[dateKey(selectedDate)] || [];
  const year = visibleMonth.getFullYear();
  const month = visibleMonth.getMonth();
  const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const previousMonthDays = new Date(year, month, 0).getDate();

  const cells = Array.from({ length: 42 }, (_, index) => {
    const offset = index - firstWeekday + 1;
    if (offset < 1) return { date: new Date(year, month - 1, previousMonthDays + offset), outside: true };
    if (offset > daysInMonth) return { date: new Date(year, month + 1, offset - daysInMonth), outside: true };
    return { date: new Date(year, month, offset), outside: false };
  });

  const changeMonth = (offset: number) => {
    const nextMonth = new Date(year, month + offset, 1);
    setVisibleMonth(nextMonth);
    setSelectedDate(nextMonth);
  };

  return (
    <DashboardShell role="PROVIDER">
      <div className="space-y-gutter">
        <header>
          <h1 className="font-headline-lg text-headline-lg text-on-surface">Lịch làm việc</h1>
          <p className="mt-1 text-on-surface-variant">Theo dõi lịch hẹn, công việc và doanh thu theo ngày.</p>
        </header>

        {error && <div className="rounded-2xl bg-error/10 px-4 py-3 text-sm text-error">{error}</div>}

        {loading ? (
          <div className="grid gap-gutter xl:grid-cols-12" aria-busy="true">
            <div className="h-[620px] animate-pulse rounded-3xl bg-surface-container xl:col-span-9" />
            <div className="h-[420px] animate-pulse rounded-3xl bg-surface-container xl:col-span-3" />
          </div>
        ) : (
          <div className="grid items-start gap-gutter xl:grid-cols-12">
            <section className="min-w-0 rounded-3xl border border-outline-variant/30 bg-surface-container-lowest p-4 shadow-sm sm:p-md xl:col-span-9">
              <div className="mb-md flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-headline-md text-headline-md capitalize text-on-surface">
                  {visibleMonth.toLocaleDateString('vi-VN', { month: 'long', year: 'numeric' })}
                </h2>
                <div className="flex gap-2">
                  <input
                    type="month"
                    aria-label="Chọn tháng xem lịch và doanh thu"
                    value={`${year}-${String(month + 1).padStart(2, '0')}`}
                    onChange={(event) => {
                      if (!/^\d{4}-\d{2}$/.test(event.target.value)) return;
                      const [nextYear, nextMonth] = event.target.value.split('-').map(Number);
                      const date = new Date(nextYear, nextMonth - 1, 1);
                      setVisibleMonth(date);
                      setSelectedDate(date);
                    }}
                    className="min-w-0 rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-3 text-sm focus-visible:outline-primary"
                  />
                  <button type="button" onClick={() => changeMonth(-1)} aria-label="Tháng trước" className="grid h-10 w-10 place-items-center rounded-xl border border-outline-variant/40 hover:bg-surface-container-low"><ChevronLeft aria-hidden="true" size={24} /></button>
                  <button type="button" onClick={() => changeMonth(1)} aria-label="Tháng sau" className="grid h-10 w-10 place-items-center rounded-xl border border-outline-variant/40 hover:bg-surface-container-low"><ChevronRight aria-hidden="true" size={24} /></button>
                </div>
              </div>

              <div className="mb-md rounded-2xl bg-primary/5 px-4 py-3" aria-live="polite" aria-busy={revenue.loading}>
                <p className="text-sm text-on-surface-variant">Doanh thu trước phí tháng {month + 1}/{year}</p>
                {revenue.loading ? <p className="mt-1 text-sm">Đang tải doanh thu…</p>
                  : revenue.error ? <p className="mt-1 text-sm text-error" role="alert">{revenue.error}</p>
                    : <>
                      <p className="mt-1 text-xl font-bold tabular-nums text-primary">{formatMoney(revenue.total)}</p>
                      {revenue.total === 0 && <p className="mt-1 text-xs text-on-surface-variant">Tháng này chưa phát sinh doanh thu.</p>}
                    </>}
              </div>

              <div className="overflow-x-auto rounded-2xl border border-outline-variant/30">
                <div className="min-w-[700px]">
                  <div className="grid grid-cols-7 bg-surface-container-low">
                    {['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'CN'].map((day) => <div key={day} className="py-3 text-center text-xs font-bold text-on-surface-variant">{day}</div>)}
                  </div>
                  <div className="grid grid-cols-7 gap-px bg-outline-variant/30">
                    {cells.map(({ date, outside }) => {
                      const dayOrders = ordersByDate[dateKey(date)] || [];
                      const selected = dateKey(date) === dateKey(selectedDate);
                      const current = dateKey(date) === dateKey(today);
                      const dayRevenue = outside ? 0 : revenue.earningsByDay.get(dateKey(date)) ?? 0;
                      return (
                        <button
                          key={date.toISOString()}
                          type="button"
                          onClick={() => { setSelectedDate(date); setVisibleMonth(new Date(date.getFullYear(), date.getMonth(), 1)); }}
                          className={`flex min-h-36 min-w-0 flex-col bg-surface-container-lowest p-2 text-left transition hover:bg-primary/5 ${outside ? 'text-outline/50' : ''} ${selected ? 'ring-2 ring-inset ring-primary' : ''}`}
                        >
                          <span className="flex w-full items-center justify-between gap-1">
                            <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold ${current ? 'bg-primary text-on-primary' : ''}`}>{date.getDate()}</span>
                            {dayOrders.length > 2 && <span className="whitespace-nowrap text-[9px] font-bold text-primary">+{dayOrders.length - 2} công việc</span>}
                          </span>
                          <span className="mt-1 block w-full min-w-0 space-y-1">
                            {dayOrders.slice(0, 2).map((order) => (
                              <span key={order._id} className={`block truncate rounded-md px-1.5 py-1 text-[10px] font-bold ${toneChipClasses[getOrderStatusMeta(order.status).tone]}`}>{orderDate(order).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })} · {order.serviceId?.name || 'Dịch vụ'}</span>
                            ))}
                          </span>
                          {dayRevenue > 0 && <span className="mt-auto self-center pt-2"><span className="block rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold tabular-nums text-amber-800" title={`Doanh thu: ${formatMoney(dayRevenue)}`} aria-label={`Doanh thu: ${formatMoney(dayRevenue)}`}>{formatDayRevenue(dayRevenue)}</span></span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>

            <aside className="rounded-3xl border border-outline-variant/30 bg-surface-container-lowest p-4 shadow-sm sm:p-md xl:sticky xl:top-24 xl:col-span-3">
              <div className="mb-md flex items-end justify-between gap-3 border-b border-outline-variant/30 pb-md">
                <div>
                  <h2 className="font-headline-md text-headline-md">{dateKey(selectedDate) === dateKey(today) ? 'Hôm nay' : `Ngày ${selectedDate.getDate()}`}</h2>
                  <p className="mt-1 text-xs capitalize text-on-surface-variant">{selectedDate.toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: 'long' })}</p>
                </div>
                <span className="rounded-xl bg-primary/10 px-3 py-2 text-sm font-bold text-primary">{selectedOrders.length}</span>
              </div>

              {selectedOrders.length ? (
                <div className="max-h-[65vh] space-y-3 overflow-y-auto pr-1">
                  {selectedOrders.map((order) => {
                    const customer = getCustomer(order);
                    return (
                      <article key={order._id} className="rounded-2xl border border-outline-variant/30 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${toneChipClasses[getOrderStatusMeta(order.status).tone]}`}>{getOrderStatusMeta(order.status).label}</span>
                          <span className="text-xs text-on-surface-variant">{orderDate(order).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</span>
                        </div>
                        <h3 className="mt-3 font-bold text-on-surface">{order.serviceId?.name || 'Dịch vụ'}</h3>
                        {order.schedule && <p className="mt-1 text-xs text-on-surface-variant">{order.schedule.durationMinutes} phút thực hiện · {order.schedule.bufferMinutes} phút dự phòng{order.schedule.expectedEndAt && ` · Kết thúc dự kiến ${new Date(order.schedule.expectedEndAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`}</p>}
                        {customer?.fullName && <p className="mt-2 text-sm text-on-surface-variant">{customer.fullName}</p>}
                        {formatAddress(order) && <p className="mt-1 line-clamp-2 text-xs text-on-surface-variant">{formatAddress(order)}</p>}
                        <div className="mt-3 flex items-center justify-between border-t border-outline-variant/20 pt-3">
                          <span className="font-bold text-primary tabular-nums">{formatProviderOrderAmount(order)}</span>
                          <Link to={`/provider/orders/${order._id}`} className="text-xs font-bold text-primary hover:underline">Chi tiết</Link>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-2xl border-2 border-dashed border-outline-variant/40 px-4 py-10 text-center">
                  <CalendarCheck aria-hidden="true" size={36} className="text-outline" />
                  <p className="mt-2 font-bold">Chưa có công việc</p>
                  <p className="mt-1 text-sm text-on-surface-variant">Ngày này chưa có lịch hẹn.</p>
                </div>
              )}
            </aside>
          </div>
        )}
      </div>
    </DashboardShell>
  );
}
