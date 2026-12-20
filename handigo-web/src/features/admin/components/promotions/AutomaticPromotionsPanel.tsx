import { AutomaticPromotionEditor } from './AutomaticPromotionEditor';
import { AdminRefreshButton } from "@/features/admin/components/shared/AdminPageHeader";
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Modal } from '@/components/common/Modal';
import { useToast, useToastFeedback } from '@/components/common/Toast';
import { AsyncState } from '@/components/common/AsyncState';
import { DataTable, type DataTableColumn } from '@/components/common/dashboard/DataTable';
import { TableSkeleton } from '@/components/common/dashboard/TableSkeleton';
import { toneChipClasses, type StatusTone } from '@/utils/statusTone';
import { getErrorMessage } from '@/utils/apiError';
import { promotionApi, type AutomaticPromotion, type PromotionPayload } from '../../api/promotion.api';
import { categoryServiceApi } from '../../api/categoryService.api';
import type { Service } from '../../types/categoryService.types';
import { PromotionHeader } from './PromotionHeader';
import { dateTime, discountText } from './promotion-format';

const empty: PromotionPayload = { name: '', description: '', discountType: 'PERCENT', discountValue: 10,
  maxDiscountAmount: null, minOrderAmount: null, usageLimit: null, startAt: '', endAt: '', status: 'INACTIVE', serviceIds: [], priority: 0, allowVoucher: false };
const localDate = (value: string) => value ? new Date(new Date(value).getTime() - new Date(value).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';

function promotionState(item: AutomaticPromotion, now: number): { label: string; tone: StatusTone } {
  if (item.status !== "ACTIVE") return { label: "Tạm dừng", tone: "neutral" };
  if (Date.parse(item.endAt) < now) return { label: "Kết thúc", tone: "neutral" };
  if (item.usageLimit != null && item.usedCount >= item.usageLimit) return { label: "Hết lượt", tone: "warning" };
  if (Date.parse(item.startAt) > now) return { label: "Sắp bắt đầu", tone: "info" };
  return { label: "Đang áp dụng", tone: "success" };
}

export function AutomaticPromotionsPanel({ tabs }: { tabs: ReactNode }) {
  const { addToast } = useToast();
  const [items, setItems] = useState<AutomaticPromotion[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [, setError] = useToastFeedback<string>('', 'error');
  const [loadError, setLoadError] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<PromotionPayload>(empty);
  const [deleting, setDeleting] = useState<AutomaticPromotion | null>(null);
  const [now, setNow] = useState(Date.now);
  const load = useCallback(async () => {
    setLoading(true); setError(''); setLoadError('');
    try {
      const [rows, catalog] = await Promise.all([promotionApi.list(), categoryServiceApi.listServices({ limit: 100 })]);
      const remaining = await Promise.all(Array.from({ length: Math.max(0, catalog.pagination.totalPages - 1) }, (_, index) => categoryServiceApi.listServices({ page: index + 2, limit: 100 })));
      setItems(rows); setServices([catalog, ...remaining].flatMap(page => page.items)); setNow(Date.now());
    }
    catch (cause) { const message = getErrorMessage(cause, 'Không thể tải chương trình khuyến mãi.'); setError(message); setLoadError(message); }
    finally { setLoading(false); }
  }, [setError]);
  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    const clock = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => { window.clearTimeout(timer); window.clearInterval(clock); };
  }, [load]);
  const save = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try { await promotionApi.save({ ...form, startAt: new Date(form.startAt).toISOString(), endAt: new Date(form.endAt).toISOString() }, editing ?? undefined); setOpen(false); addToast('Đã lưu chương trình khuyến mãi.', 'success'); await load(); }
    catch (cause) { setError(getErrorMessage(cause, 'Không thể lưu chương trình.')); }
    finally { setBusy(false); }
  };
  const edit = (item: AutomaticPromotion) => {
    setEditing(item._id);
    setForm({
      ...empty,
      ...Object.fromEntries(Object.keys(empty).map(key => [key, item[key as keyof AutomaticPromotion]])),
      serviceIds: item.serviceIds ?? [],
      startAt: localDate(item.startAt),
      endAt: localDate(item.endAt),
    });
    setOpen(true);
  };
  const columns: DataTableColumn<AutomaticPromotion>[] = [
    { key: 'name', header: 'Chương trình', className: 'md:w-[29%]', render: item => (
      <div className="min-w-0 break-words">
        <p className="font-semibold">{item.name}</p>
        <p className="mt-1 text-xs text-on-surface-variant">
          {item.serviceIds?.length ? `${item.serviceIds.length} dịch vụ` : "Toàn hệ thống"}
        </p>
      </div>
    ) },
    { key: 'discount', header: 'Ưu đãi', className: 'tabular-nums font-semibold', render: discountText },
    { key: 'usage', header: 'Lượt dùng', className: 'tabular-nums', render: item => `${item.usedCount.toLocaleString('vi-VN')}${item.usageLimit == null ? '' : ` / ${item.usageLimit.toLocaleString('vi-VN')}`}` },
    { key: 'dates', header: 'Hiệu lực', className: 'tabular-nums text-sm', render: item => <>
      <time dateTime={item.startAt} className="block">{dateTime.format(new Date(item.startAt))}</time>
      <time dateTime={item.endAt} className="block text-on-surface-variant">Đến {dateTime.format(new Date(item.endAt))}</time>
    </> },
    { key: 'status', header: 'Trạng thái', render: item => {
      const state = promotionState(item, now);
      return <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${toneChipClasses[state.tone]}`}>{state.label}</span>;
    } },
    { key: 'actions', header: 'Thao tác', className: 'text-right', render: item => (
      <div className="flex justify-end gap-1">
        <button type="button" className="grid size-10 place-items-center rounded-lg text-primary hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-primary" aria-label={`Sửa chương trình ${item.name}`} onClick={() => edit(item)}><Pencil size={17} aria-hidden="true" /></button>
        <button type="button" className="grid size-10 place-items-center rounded-lg text-error hover:bg-error/10 focus-visible:outline-2 focus-visible:outline-primary" aria-label={`Xóa chương trình ${item.name}`} onClick={() => setDeleting(item)}><Trash2 size={17} aria-hidden="true" /></button>
      </div>
    ) },
  ];
  return <div className="space-y-4">
    <PromotionHeader tabs={tabs} actions={<>
      <AdminRefreshButton onRefresh={() => void load()} loading={loading} />
      <button type="button" onClick={() => { setForm(empty); setEditing(null); setOpen(true); }} className="btn-primary inline-flex items-center gap-2"><Plus size={18} aria-hidden="true" />Tạo chương trình</button>
    </>}>
      <AsyncState loading={loading} error={loadError} empty={!items.length} emptyMessage="Chưa có chương trình khuyến mãi." onRetry={load}
        skeleton={<TableSkeleton columns={columns.length} rowCount={3} />}>
        <DataTable columns={columns} rows={items} rowKey={item => item._id} minWidthClassName="min-w-[760px]" />
      </AsyncState>
    </PromotionHeader>
    {open && <AutomaticPromotionEditor editing={Boolean(editing)} form={form} services={services} busy={busy}
      onChange={setForm} onClose={() => setOpen(false)} onSubmit={save} />}
    <Modal open={Boolean(deleting)} title="Xóa chương trình khuyến mãi" onClose={() => { if (!busy) setDeleting(null); }}><p>Ngừng và xóa chương trình “{deleting?.name}”?</p><button type="button" disabled={busy} className="mt-4 min-h-11 rounded-lg bg-error px-4 font-semibold text-on-error" onClick={async () => { if (!deleting) return; setBusy(true); try { await promotionApi.remove(deleting._id); setDeleting(null); addToast('Đã xóa chương trình khuyến mãi.', 'success'); await load(); } catch { setError('Không thể xóa chương trình.'); } finally { setBusy(false); } }}>Xác nhận xóa</button></Modal>
  </div>;
}
