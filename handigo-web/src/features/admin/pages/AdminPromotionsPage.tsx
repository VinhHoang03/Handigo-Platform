import { useToastFeedback } from "@/components/common/Toast";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { AsyncState } from "@/components/common/AsyncState";
import { DashboardShell } from "@/components/common/DashboardShell";
import { Pagination } from "@/components/common/Pagination";
import { DataTable } from "@/components/common/dashboard/DataTable";
import { TableSkeleton } from "@/components/common/dashboard/TableSkeleton";
import { voucherApi } from "../api/voucher.api";
import { PromotionConfirmDialogs } from "../components/promotions/PromotionConfirmDialogs";
import { PromotionHeader } from "../components/promotions/PromotionHeader";
import { PromotionToolbar } from "../components/promotions/PromotionToolbar";
import { buildVoucherColumns } from "../components/promotions/promotion-table-columns";
import { VoucherModal } from "../components/promotions/VoucherModal";
import { RewardOffersPanel } from "../components/promotions/RewardOffersPanel";
import {
  buildPayload,
  emptyForm,
  getErrorMessage,
  toLocalInputValue,
  type VoucherFormState,
} from "../components/promotions/promotion-format";
import type { Voucher, VoucherQuery } from "../types/voucher.types";
import { AutomaticPromotionsPanel } from '../components/promotions/AutomaticPromotionsPanel';

export default function AdminPromotionsPage() {
  const [automatic, setAutomatic] = useState(false);
  const [query, setQuery] = useState<VoucherQuery>({
    page: 1,
    limit: 10,
    search: "",
    status: "",
    source: "all",
  });
  const [items, setItems] = useState<Voucher[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useToastFeedback<string>("", "error");
  // Chỉ lỗi tải danh sách mới thay bảng; lỗi thao tác không xóa dữ liệu đang xem.
  const [loadError, setLoadError] = useState("");
  const [notice, setNotice] = useToastFeedback<string>("", "success");
  const [busy, setBusy] = useState(false);
  const [modalMode, setModalMode] = useState<"create" | "edit" | null>(null);
  const [form, setForm] = useState<VoucherFormState>(emptyForm);
  const [editing, setEditing] = useState<Voucher | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Voucher | null>(null);
  const [toggleTarget, setToggleTarget] = useState<Voucher | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(""); setLoadError("");
    try {
      const params = {
        ...query,
        search: query.search?.trim() || undefined,
        status: query.status || undefined,
      };
      const result = await voucherApi.list(params);
      setItems(result.items);
      setTotalPages(result.pagination.totalPages || 1);
    } catch (err) {
      const loadMessage = getErrorMessage(err);
      setError(loadMessage); setLoadError(loadMessage);
    } finally {
      setLoading(false);
    }
  }, [query, setError]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 250);
    return () => window.clearTimeout(timer);
  }, [load]);

  const stats = useMemo(() => {
    const active = items.filter((item) => item.status === "ACTIVE" && item.isActive).length;
    const inactive = items.filter((item) => item.status === "INACTIVE" || !item.isActive).length;
    const used = items.reduce((total, item) => total + item.usedCount, 0);
    return { active, inactive, used };
  }, [items]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setModalMode("create");
  };

  const openEdit = (voucher: Voucher) => {
    setEditing(voucher);
    setForm({
      code: voucher.code,
      name: voucher.name,
      description: voucher.description || "",
      discountType: voucher.discountType,
      discountValue: String(voucher.discountValue),
      maxDiscountAmount: voucher.maxDiscountAmount == null ? "" : String(voucher.maxDiscountAmount),
      minOrderAmount: voucher.minOrderAmount == null ? "" : String(voucher.minOrderAmount),
      usageLimit: voucher.usageLimit == null ? "" : String(voucher.usageLimit),
      perUserLimit: voucher.perUserLimit == null ? "" : String(voucher.perUserLimit),
      startAt: toLocalInputValue(voucher.startAt),
      endAt: toLocalInputValue(voucher.endAt),
      status: voucher.status === "ACTIVE" ? "ACTIVE" : "INACTIVE",
    });
    setModalMode("edit");
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const payload = buildPayload(form);
      if (modalMode === "edit" && editing) await voucherApi.update(editing.id, payload);
      else await voucherApi.create(payload);
      setModalMode(null);
      setEditing(null);
      setNotice(modalMode === "edit" ? "Đã cập nhật mã giảm giá." : "Đã tạo mã giảm giá mới.");
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const confirmToggle = async () => {
    if (!toggleTarget) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (toggleTarget.isActive && toggleTarget.status === "ACTIVE") await voucherApi.disable(toggleTarget.id);
      else await voucherApi.enable(toggleTarget.id);
      setNotice("Đã cập nhật trạng thái mã giảm giá.");
      setToggleTarget(null);
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await voucherApi.delete(deleteTarget.id);
      setNotice("Đã xóa mã giảm giá.");
      setDeleteTarget(null);
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const columns = buildVoucherColumns({ onEdit: openEdit, onToggle: setToggleTarget, onDelete: setDeleteTarget });

  const tabs = <div className="flex flex-wrap gap-2">{([[false, "Mã giảm giá nhập mã"], [true, "Khuyến mãi tự động"]] as const).map(([value, label]) => <button key={label} type="button" aria-pressed={automatic === value} onClick={() => setAutomatic(value)} className="min-h-11 rounded-xl border border-outline-variant px-4 text-sm font-semibold text-on-surface-variant aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-on-primary">{label}</button>)}</div>;

  return (
    <DashboardShell role="ADMIN">
      {automatic ? <AutomaticPromotionsPanel tabs={tabs} /> : <>
      <div className="space-y-6">
        <PromotionHeader tabs={tabs} stats={stats} notice={notice} error={error} onCreate={openCreate} onRefresh={() => void load()} loading={loading} />

        <RewardOffersPanel />

        <h2 className="text-lg font-bold text-on-surface">Mã giảm giá đã phát hành</h2>

        <PromotionToolbar query={query} onQueryChange={setQuery} />

        <AsyncState
          loading={loading}
          error={loadError}
          onRetry={load}
          skeleton={<TableSkeleton columns={columns.length} rowCount={query.limit || 10} />}
        >
          <DataTable
            columns={columns}
            rows={items}
            rowKey={(voucher) => voucher.id}
            emptyState={<div className="p-10 text-center text-on-surface-variant">Chưa có mã giảm giá phù hợp.</div>}
            minWidthClassName="min-w-[900px]"
          />
        </AsyncState>
        <Pagination page={query.page || 1} totalPages={totalPages} onChange={(page) => setQuery((current) => ({ ...current, page }))} />
      </div>

      <VoucherModal
        open={Boolean(modalMode)}
        mode={modalMode || "create"}
        form={form}
        busy={busy}
        onChange={setForm}
        onClose={() => setModalMode(null)}
        onSubmit={save}
      />
      <PromotionConfirmDialogs
        toggleTarget={toggleTarget}
        deleteTarget={deleteTarget}
        busy={busy}
        onCancelToggle={() => setToggleTarget(null)}
        onConfirmToggle={confirmToggle}
        onCancelDelete={() => setDeleteTarget(null)}
        onConfirmDelete={confirmDelete}
      />
      </>}
    </DashboardShell>
  );
}
