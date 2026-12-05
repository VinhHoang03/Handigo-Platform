import { FormSelect } from "@/components/common/FormSelect";
import { AdminPageTitle, AdminRefreshButton } from "@/features/admin/components/shared/AdminPageHeader";
import { useToast, useToastFeedback } from "@/components/common/Toast";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Search } from "lucide-react";
import { AsyncState } from "@/components/common/AsyncState";
import { DashboardShell } from "@/components/common/DashboardShell";
import { DataTable } from "@/components/common/dashboard/DataTable";
import { Pagination } from "@/components/common/Pagination";
import type { WalletTransaction } from "@/features/wallet/types/wallet.types";
import { getErrorMessage } from "@/utils/apiError";
import { adminOperationsApi } from "../api/adminOperations.api";
import { buildWalletTableColumns } from "../components/wallets/wallet-table-columns";
import { WalletDetailModal } from "../components/wallets/WalletDetailModal";
import type {
  AdminWalletDetail,
  AdminWalletQuery,
  AdminWalletRow,
} from "../types/adminOperations.types";

export default function AdminWalletsPage() {
  const { addToast } = useToast();
  const [query, setQuery] = useState<AdminWalletQuery>({ page: 1, limit: 20, sortByBalance: "desc" });
  const [searchInput, setSearchInput] = useState("");
  const [items, setItems] = useState<AdminWalletRow[]>([]);
  const [selected, setSelected] = useState<AdminWalletDetail | null>(null);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [transactionPage, setTransactionPage] = useState(1);
  const [transactionTotalPages, setTransactionTotalPages] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [, setError] = useToastFeedback<string>("", "error");
  // Chỉ lỗi tải danh sách mới thay bảng; lỗi thao tác không xóa dữ liệu đang xem.
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useToastFeedback<string>("", "error");
  const [direction, setDirection] = useState<"in" | "out">("in");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(""); setLoadError("");
      const result = await adminOperationsApi.wallets(query);
      setItems(result.items);
      setTotalPages(result.pagination.totalPages || 1);
    } catch (requestError) {
      const loadMessage = getErrorMessage(requestError, "Không thể tải danh sách ví.");
      setError(loadMessage); setLoadError(loadMessage);
    } finally {
      setLoading(false);
    }
  }, [query, setError]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timeoutId);
  }, [load]);

  const loadDetail = async (providerId: string, page = 1) => {
    try {
      setDetailLoading(true);
      setActionError("");
      const [detail, history] = await Promise.all([
        adminOperationsApi.wallet(providerId),
        adminOperationsApi.walletTransactions(providerId, { page, limit: 10 }),
      ]);
      setSelected(detail);
      setTransactions(history.items);
      setTransactionPage(page);
      setTransactionTotalPages(history.pagination.totalPages || 1);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Không thể tải chi tiết ví."));
    } finally {
      setDetailLoading(false);
    }
  };

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    setQuery((current) => ({ ...current, page: 1, search: searchInput.trim() || undefined }));
  };

  const adjust = async () => {
    if (!selected) return;
    try {
      setBusy(true);
      setActionError("");
      await adminOperationsApi.adjustWallet(selected.providerId, {
        amount: Number(amount),
        direction,
        reason: reason.trim(),
      });
      setAmount("");
      addToast("Đã điều chỉnh số dư ví.", "success");
      setReason("");
      await Promise.all([load(), loadDetail(selected.providerId, 1)]);
    } catch (requestError) {
      setActionError(getErrorMessage(requestError, "Không thể điều chỉnh số dư ví."));
    } finally {
      setBusy(false);
    }
  };

  const closeDetail = () => {
    setSelected(null);
    setTransactions([]);
    setActionError("");
  };

  return (
    <DashboardShell role="ADMIN">
      <header className="admin-page-header">
        <div>
          <AdminPageTitle title="Quản lý ví nhà cung cấp" />
        </div>
        <AdminRefreshButton onRefresh={() => void load()} loading={loading} />
      </header>

      <section className="application-filters rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-4">
        <form onSubmit={submitSearch} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="min-w-0 flex-1">
            <span className="application-filter-label">Tìm kiếm</span>
            <span className="relative block">
            <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant" />
            <input
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              maxLength={100}
              placeholder="Tìm theo tên, email hoặc số điện thoại…"
              aria-label="Tìm nhà cung cấp"
              className="application-search"
            />
            </span>
          </label>
          <FormSelect
            value={query.sortByBalance ?? "desc"}
            onValueChange={(value) =>
              setQuery((current) => ({
                ...current,
                page: 1,
                sortByBalance: value as "asc" | "desc",
              }))
            }
            id="admin-wallet-sort" label="Sắp xếp theo số dư"
          >
            <option value="desc">Số dư cao đến thấp</option>
            <option value="asc">Số dư thấp đến cao</option>
          </FormSelect>
          <button type="submit" className="btn-primary">Tìm kiếm</button>
        </form>
      </section>

      <AsyncState
        loading={loading}
        error={loadError}
        empty={!items.length}
        emptyMessage="Không có ví nhà cung cấp phù hợp."
        onRetry={load}
      >
        <DataTable
          columns={buildWalletTableColumns((providerId) => void loadDetail(providerId))}
          rows={items}
          rowKey={(wallet) => wallet.providerId}
          minWidthClassName="min-w-[850px]"
        />
      </AsyncState>

      <Pagination
        page={query.page || 1}
        totalPages={totalPages}
        onChange={(page) => setQuery((current) => ({ ...current, page }))}
      />

      <WalletDetailModal
        detail={selected}
        detailLoading={detailLoading}
        transactions={transactions}
        transactionPage={transactionPage}
        transactionTotalPages={transactionTotalPages}
        onTransactionPageChange={(page) => void loadDetail(selected!.providerId, page)}
        onClose={closeDetail}
        busy={busy}
        actionError={actionError}
        direction={direction}
        onDirectionChange={setDirection}
        amount={amount}
        onAmountChange={setAmount}
        reason={reason}
        onReasonChange={setReason}
        onSubmitAdjust={adjust}
      />
    </DashboardShell>
  );
}
