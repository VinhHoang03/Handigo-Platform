import { FormSelect } from "@/components/common/FormSelect";
import { AdminPageTitle, AdminRefreshButton } from "@/features/admin/components/shared/AdminPageHeader";
import { useToastFeedback } from "@/components/common/Toast";
import { useCallback, useEffect, useState } from "react";
import { AsyncState } from "@/components/common/AsyncState";
import { DashboardShell } from "@/components/common/DashboardShell";
import { DataTable } from "@/components/common/dashboard/DataTable";
import { Pagination } from "@/components/common/Pagination";
import { getErrorMessage } from "@/utils/apiError";
import { adminOperationsApi } from "../api/adminOperations.api";
import {
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  PAYMENT_TYPE_LABELS,
} from "../components/payments/payment-constants";
import { buildPaymentTableColumns } from "../components/payments/payment-table-columns";
import { PaymentDetailModal } from "../components/payments/PaymentDetailModal";
import type {
  AdminPayment,
  PaymentMethod,
  PaymentQuery,
  PaymentStatus,
  PaymentType,
} from "../types/adminOperations.types";

export default function AdminPaymentsPage() {
  const [query, setQuery] = useState<PaymentQuery>({ page: 1, limit: 20 });
  const [items, setItems] = useState<AdminPayment[]>([]);
  const [selected, setSelected] = useState<AdminPayment | null>(null);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [retryingRefund, setRetryingRefund] = useState(false);
  const [, setError] = useToastFeedback<string>("", "error");
  // Chỉ lỗi tải danh sách mới thay bảng; lỗi thao tác không xóa dữ liệu đang xem.
  const [loadError, setLoadError] = useState("");
  const [, setNotice] = useToastFeedback<string>("", "success");

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(""); setLoadError("");
      const result = await adminOperationsApi.payments(query);
      setItems(result.items);
      setTotalPages(result.pagination.totalPages || 1);
    } catch (requestError) {
      const loadMessage = getErrorMessage(requestError, "Không thể tải lịch sử thanh toán.");
      setError(loadMessage); setLoadError(loadMessage);
    } finally {
      setLoading(false);
    }
  }, [query, setError]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timeoutId);
  }, [load]);

  const openDetail = async (id: string) => {
    try {
      setDetailLoading(true);
      setSelected(await adminOperationsApi.payment(id));
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Không thể tải chi tiết giao dịch."));
    } finally {
      setDetailLoading(false);
    }
  };

  const retryRefund = async () => {
    if (!selected) return;
    try {
      setRetryingRefund(true);
      setError("");
      setNotice("");
      await adminOperationsApi.retryPaymentRefund(selected._id);
      setSelected(await adminOperationsApi.payment(selected._id));
      setNotice("Đã đưa yêu cầu hoàn tiền vào hàng đợi xử lý lại.");
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Không thể thử lại yêu cầu hoàn tiền."));
    } finally {
      setRetryingRefund(false);
    }
  };

  return (
    <DashboardShell role="ADMIN">
      <header className="admin-page-header">
        <div>
          <AdminPageTitle title="Quản lý thanh toán" />
        </div>
        <AdminRefreshButton onRefresh={() => void load()} loading={loading} />
      </header>


      <section aria-label="Bộ lọc thanh toán" className="application-filters grid gap-4 rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-4 sm:grid-cols-3">
        <FormSelect
          value={query.status || ""}
          onValueChange={(value) =>
            setQuery((current) => ({
              ...current,
              page: 1,
              status: (value || undefined) as PaymentStatus | undefined,
            }))
          }
          id="admin-payment-status" label="Trạng thái"
        >
          <option value="">Tất cả trạng thái</option>
          {Object.entries(PAYMENT_STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </FormSelect>
        <FormSelect
          value={query.method || ""}
          onValueChange={(value) =>
            setQuery((current) => ({
              ...current,
              page: 1,
              method: (value || undefined) as PaymentMethod | undefined,
            }))
          }
          id="admin-payment-method" label="Phương thức"
        >
          <option value="">Tất cả phương thức</option>
          {Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </FormSelect>
        <FormSelect
          value={query.paymentType || ""}
          onValueChange={(value) =>
            setQuery((current) => ({
              ...current,
              page: 1,
              paymentType: (value || undefined) as PaymentType | undefined,
            }))
          }
          id="admin-payment-type" label="Loại thanh toán"
        >
          <option value="">Tất cả loại thanh toán</option>
          {Object.entries(PAYMENT_TYPE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </FormSelect>
      </section>

      <AsyncState
        loading={loading}
        error={loadError}
        empty={!items.length}
        emptyMessage="Không có giao dịch phù hợp."
        onRetry={load}
      >
        <DataTable
          columns={buildPaymentTableColumns((paymentId) => void openDetail(paymentId))}
          rows={items}
          rowKey={(payment) => payment._id}
          minWidthClassName="min-w-[980px]"
        />
      </AsyncState>

      <Pagination
        page={query.page || 1}
        totalPages={totalPages}
        onChange={(page) => setQuery((current) => ({ ...current, page }))}
      />

      <PaymentDetailModal
        payment={selected}
        loading={detailLoading}
        retryingRefund={retryingRefund}
        onRetryRefund={() => void retryRefund()}
        onClose={() => setSelected(null)}
      />
    </DashboardShell>
  );
}
