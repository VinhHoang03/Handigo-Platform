import { useToastFeedback } from "@/components/common/Toast";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { AsyncState } from "@/components/common/AsyncState";
import { DashboardShell } from "@/components/common/DashboardShell";
import { Pagination } from "@/components/common/Pagination";
import { DataTable } from "@/components/common/dashboard/DataTable";
import { TableSkeleton } from "@/components/common/dashboard/TableSkeleton";
import { AdminRefreshButton } from "../components/shared/AdminPageHeader";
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

const sections = [
  ["automatic", "Tự động"],
  ["vouchers", "Mã giảm giá"],
  ["rewards", "Gói đổi điểm"],
] as const;

export default function AdminPromotionsPage() {
  const [section, setSection] = useState<(typeof sections)[number][0]>("automatic");
  const [query, setQuery] = useState<VoucherQuery>({
    page: 1,
    limit: 10,
    search: "",
    status: "",
    source: "all",
  });
  const [items, setItems] = useState<Voucher[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [, setError] = useToastFeedback<string>("", "error");
  // Chỉ lỗi tải danh sách mới thay bảng; lỗi thao tác không xóa dữ liệu đang xem.
  const [loadError, setLoadError] = useState("");
  const [, setNotice] = useToastFeedback<string>("", "success");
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
      setTotal(result.pagination.total);
      setTotalPages(result.pagination.totalPages || 1);
    } catch (err) {
      const loadMessage = getErrorMessage(err);
      setError(loadMessage); setLoadError(loadMessage);
    } finally {
      setLoading(false);
    }
  }, [query, setError]);

  useEffect(() => {
    if (section !== "vouchers") return;
    const timer = window.setTimeout(() => void load(), 250);
    return () => window.clearTimeout(timer);
  }, [load, section]);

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

  const tabs = (
    <div role="group" aria-label="Loại khuyến mãi" className="inline-flex max-w-full flex-wrap gap-1 rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-1">
      {sections.map(([value, label]) => (
        <button key={value} type="button" aria-pressed={section === value} onClick={() => setSection(value)}
          className="min-h-10 rounded-lg px-3 text-sm font-semibold text-on-surface-variant hover:bg-surface-container-low focus-visible:outline-2 focus-visible:outline-primary aria-pressed:bg-primary/10 aria-pressed:text-primary">
          {label}
        </button>
      ))}
    </div>
  );

  return (
    <DashboardShell role="ADMIN">
      {section === "automatic" ? <AutomaticPromotionsPanel tabs={tabs} /> :
      section === "rewards" ? <RewardOffersPanel tabs={tabs} /> : <>
      <div className="space-y-4">
        <PromotionHeader tabs={tabs} actions={
          <>
            <AdminRefreshButton onRefresh={() => void load()} loading={loading} />
            <button type="button" onClick={openCreate} className="btn-primary inline-flex items-center gap-2">
              <Plus aria-hidden="true" size={18} /> Tạo mã giảm giá
            </button>
          </>
        }>
          <section aria-label="Danh sách mã giảm giá"
            className="min-w-0 space-y-3 md:space-y-0 md:overflow-hidden md:rounded-2xl md:border md:border-outline-variant/40 md:bg-surface-container-lowest md:[&_.application-filters]:rounded-none md:[&_.application-filters]:border-0 md:[&_.data-table]:rounded-none md:[&_.data-table]:border-0">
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
                minWidthClassName="min-w-[700px]"
              />
            </AsyncState>
            {!loading && !loadError && total > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 md:border-t md:border-outline-variant/40 md:px-4 md:py-3">
                <p className="text-sm text-on-surface-variant">{total.toLocaleString("vi-VN")} mã phù hợp</p>
                <Pagination page={query.page || 1} totalPages={totalPages} onChange={(page) => setQuery((current) => ({ ...current, page }))} />
              </div>
            )}
          </section>
        </PromotionHeader>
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
