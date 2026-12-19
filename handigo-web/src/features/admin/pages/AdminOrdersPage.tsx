import { AdminFilterBar } from "@/components/common/dashboard/AdminFilterBar";
import { useCallback, useEffect, useState } from "react";
import { X } from "lucide-react";
import { AsyncState } from "@/components/common/AsyncState";
import { FormSelect } from "@/components/common/FormSelect";
import { useToast } from "@/components/common/Toast";
import { DataTable } from "@/components/common/dashboard/DataTable";
import { Pagination } from "@/components/common/Pagination";
import { getErrorMessage } from "@/utils/apiError";
import { ORDER_STATUS_ORDER, orderStatusLabels, type OrderStatus } from "@/utils/orderStatus";
import { currentDashboardMonth } from "../components/dashboard/dashboard-period";
import { AdminPageTitle, AdminRefreshButton } from "../components/shared/AdminPageHeader";
import { AdminDatePicker } from "../components/shared/AdminDatePicker";
import { AdminSearchField } from "../components/shared/AdminSearchField";
import { AdminFeedbackDetailModal } from "../components/feedback/AdminFeedbackDetailModal";
import { OrderMobileList } from "../components/orders/OrderMobileList";
import { OrderQuickOverview } from "../components/orders/OrderQuickOverview";
import { OrderScanModal } from "../components/system-configs/OrderScanModal";
import {
  ORDER_PAYMENT_METHOD_LABELS,
  ORDER_PAYMENT_STATUS_LABELS,
  ORDER_TYPE_LABELS,
  buildOrderTableColumns,
} from "../components/orders/order-table-columns";
import { adminOrdersApi } from "../api/adminOrders.api";
import { systemConfigApi, type OrderScanReport } from "../api/systemConfig.api";
import type { AdminOrderFacets, AdminOrderListItem, AdminOrderQuery } from "../types/adminOrders.types";

const columns = buildOrderTableColumns();
const emptyFilters = { status: undefined, paymentStatus: undefined, paymentMethod: undefined, orderType: undefined, optionId: undefined, fromDate: undefined, toDate: undefined, keyword: undefined };

export default function AdminOrdersPage() {
  const { addToast } = useToast();
  const [query, setQuery] = useState<AdminOrderQuery>({ page: 1, limit: 10 });
  const [keywordInput, setKeywordInput] = useState("");
  const [items, setItems] = useState<AdminOrderListItem[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [facets, setFacets] = useState<AdminOrderFacets | null>(null);
  const [selectedOptionName, setSelectedOptionName] = useState("");
  const [detailId, setDetailId] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanReport, setScanReport] = useState<OrderScanReport | null>(null);
  const [processing, setProcessing] = useState(false);
  const [scanError, setScanError] = useState("");
  const [overviewRevision, setOverviewRevision] = useState(0);
  const month = currentDashboardMonth();

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      setLoading(true);
      setError("");
      const result = await adminOrdersApi.list(query, signal);
      setItems(result.items);
      setTotal(result.pagination.total);
      setTotalPages(result.pagination.totalPages || 1);
    } catch (cause) {
      if (signal?.aborted) return;
      setError(getErrorMessage(cause, "Không thể tải danh sách đơn hàng."));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => void load(controller.signal), 0);
    return () => { window.clearTimeout(timeoutId); controller.abort(); };
  }, [load]);

  // Số đơn của từng lựa chọn lọc phụ thuộc các bộ lọc còn lại, nên nạp lại khi chúng đổi.
  const { keyword, status, paymentStatus, paymentMethod, orderType, optionId, fromDate, toDate } = query;
  useEffect(() => {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => {
      adminOrdersApi.facets({ page: 1, limit: 1, keyword, status, paymentStatus, paymentMethod, orderType, optionId, fromDate, toDate }, controller.signal)
        .then(setFacets)
        .catch(() => { if (!controller.signal.aborted) setFacets(null); });
    }, 0);
    return () => { window.clearTimeout(timeoutId); controller.abort(); };
  }, [keyword, status, paymentStatus, paymentMethod, orderType, optionId, fromDate, toDate]);

  const optionFacets = facets?.options ?? [];
  /** Nhãn kèm số đơn; lựa chọn hết đơn (và chưa được chọn) bị khóa. */
  const countOption = (counts: Record<string, number> | undefined, value: string, label: string, selected?: string) => {
    const count = counts?.[value] ?? 0;
    return <option key={value} value={value} disabled={Boolean(counts) && count === 0 && selected !== value}>{counts ? `${label} (${count})` : label}</option>;
  };

  const patch = (changes: Partial<AdminOrderQuery>) => setQuery((current) => ({ ...current, ...changes, page: 1 }));
  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      const keyword = keywordInput.trim() || undefined;
      setQuery((current) => (current.keyword === keyword ? current : { ...current, keyword, page: 1 }));
    }, 400);
    return () => window.clearTimeout(timeoutId);
  }, [keywordInput]);
  const resetFilters = () => { setKeywordInput(""); setSelectedOptionName(""); setQuery((current) => ({ ...current, ...emptyFilters, page: 1 })); };
  const formatDay = (value: string) => value.split("-").reverse().join("/");
  const activeFilters: Array<{ key: keyof typeof emptyFilters; label: string }> = [
    query.keyword && { key: "keyword", label: `Tìm: “${query.keyword}”` },
    query.status && { key: "status", label: `Trạng thái đơn: ${orderStatusLabels[query.status as keyof typeof orderStatusLabels] ?? query.status}` },
    query.paymentStatus && { key: "paymentStatus", label: `Thanh toán: ${ORDER_PAYMENT_STATUS_LABELS[query.paymentStatus]}` },
    query.paymentMethod && { key: "paymentMethod", label: `Phương thức: ${ORDER_PAYMENT_METHOD_LABELS[query.paymentMethod]}` },
    query.orderType && { key: "orderType", label: `Loại đơn: ${ORDER_TYPE_LABELS[query.orderType]}` },
    query.optionId && { key: "optionId", label: `Hạng mục: ${selectedOptionName || optionFacets.find((facet) => facet.optionId === query.optionId)?.name || "đã chọn"}` },
    query.fromDate && { key: "fromDate", label: `Từ ngày: ${formatDay(query.fromDate)}` },
    query.toDate && { key: "toDate", label: `Đến ngày: ${formatDay(query.toDate)}` },
  ].filter(Boolean) as Array<{ key: keyof typeof emptyFilters; label: string }>;
  const removeFilter = (key: keyof typeof emptyFilters) => {
    if (key === "keyword") setKeywordInput("");
    if (key === "optionId") setSelectedOptionName("");
    patch({ [key]: undefined });
  };
  const selectedMonthStatus = fromDate === month.fromDate && toDate === month.toDate &&
    !keywordInput.trim() && activeFilters.every(({ key }) => key === "status" || key === "fromDate" || key === "toDate")
    ? status ?? ""
    : null;
  const filterMonth = (nextStatus?: OrderStatus) => {
    setKeywordInput("");
    setSelectedOptionName("");
    patch({ ...emptyFilters, ...month, status: nextStatus });
  };
  const refreshOrders = () => {
    setOverviewRevision((current) => current + 1);
    void load();
  };

  const scanOrders = async () => {
    if (scanning) return;
    setScanning(true);
    try {
      setScanError("");
      setScanReport(await systemConfigApi.previewOrderScan());
    } catch (cause) {
      addToast(getErrorMessage(cause, "Không thể quét đơn hàng."), "error");
    } finally {
      setScanning(false);
    }
  };

  const processOrders = async () => {
    if (!scanReport || processing) return;
    setProcessing(true);
    try {
      const { failed, skipped } = await systemConfigApi.scanOrders(scanReport.token);
      setScanReport(null);
      if (failed || skipped) {
        addToast(`Đã chạy xử lý. ${failed} lượt lỗi, ${skipped} đơn đã thay đổi từ lúc quét.`, failed ? "error" : "info");
      } else addToast("Đã xử lý các đơn trong báo cáo.", "success");
      refreshOrders();
    } catch (cause) {
      setScanError(getErrorMessage(cause, "Không thể xử lý các đơn đã quét."));
    } finally {
      setProcessing(false);
    }
  };

  return (
    <>
      <header className="admin-page-header">
        <div>
          <AdminPageTitle title="Quản lý đơn hàng" />
          <p className="mt-1 text-sm text-on-surface-variant">{total.toLocaleString("vi-VN")} đơn hàng phù hợp</p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <AdminRefreshButton onRefresh={refreshOrders} loading={loading} />
        </div>
      </header>

      <OrderQuickOverview month={month} revision={overviewRevision} selectedStatus={selectedMonthStatus}
        scanning={scanning} onFilter={filterMonth} onOpenOrder={setDetailId} onScan={() => void scanOrders()} />

      <AdminFilterBar
        label="Bộ lọc đơn hàng"
        activeCount={activeFilters.filter(({ key }) => key !== "keyword").length}
        fieldsClassName="sm:grid-cols-2 lg:grid-cols-4"
        search={
          <AdminSearchField id="admin-order-keyword" compact maxLength={100}
            placeholder="Mã đơn, tên hoặc SĐT khách hàng…" value={keywordInput}
            onValueChange={setKeywordInput} />
        }
        footer={activeFilters.length > 0 && (
          <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2" role="group" aria-label="Bộ lọc đang áp dụng">
              <span className="text-xs font-semibold text-on-surface-variant">Đang lọc</span>
              {activeFilters.map((filter) => (
                <span key={filter.key} className="inline-flex min-h-8 max-w-full items-center gap-1 rounded-full bg-primary/10 py-1 pl-3 pr-1 text-xs font-semibold text-primary">
                  <span className="truncate">{filter.label}</span>
                  <button type="button" onClick={() => removeFilter(filter.key)} aria-label={`Bỏ lọc ${filter.label}`} className="grid size-6 shrink-0 place-items-center rounded-full hover:bg-primary/15 focus-visible:outline-2 focus-visible:outline-primary">
                    <X size={14} aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
            <button type="button" onClick={resetFilters} className="inline-flex min-h-8 shrink-0 items-center rounded-full px-3 text-xs font-semibold text-primary hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-primary">Xóa bộ lọc</button>
          </div>
        )}
      >
        <FormSelect id="admin-order-status" label="Trạng thái đơn" value={query.status || ""} onValueChange={(value) => patch({ status: value || undefined })}>
          <option value="">Tất cả trạng thái</option>
          {ORDER_STATUS_ORDER.map((value) => countOption(facets?.status, value, orderStatusLabels[value], query.status))}
        </FormSelect>
        <FormSelect id="admin-order-payment-status" label="Trạng thái thanh toán" value={query.paymentStatus || ""} onValueChange={(value) => patch({ paymentStatus: (value || undefined) as AdminOrderQuery["paymentStatus"] })}>
          <option value="">Tất cả thanh toán</option>
          {Object.entries(ORDER_PAYMENT_STATUS_LABELS).map(([value, label]) => countOption(facets?.paymentStatus, value, label, query.paymentStatus))}
        </FormSelect>
        <FormSelect id="admin-order-payment-method" label="Phương thức thanh toán" value={query.paymentMethod || ""} onValueChange={(value) => patch({ paymentMethod: (value || undefined) as AdminOrderQuery["paymentMethod"] })}>
          <option value="">Tất cả phương thức</option>
          {Object.entries(ORDER_PAYMENT_METHOD_LABELS).map(([value, label]) => countOption(facets?.paymentMethod, value, label, query.paymentMethod))}
        </FormSelect>
        <FormSelect id="admin-order-type" label="Loại đơn" value={query.orderType || ""} onValueChange={(value) => patch({ orderType: (value || undefined) as AdminOrderQuery["orderType"] })}>
          <option value="">Tất cả loại đơn</option>
          {Object.entries(ORDER_TYPE_LABELS).map(([value, label]) => countOption(facets?.orderType, value, label, query.orderType))}
        </FormSelect>
        <FormSelect id="admin-order-option" label="Hạng mục dịch vụ" value={query.optionId || ""} onValueChange={(value) => {
          setSelectedOptionName(optionFacets.find((facet) => facet.optionId === value)?.name ?? "");
          patch({ optionId: value || undefined });
        }}>
          <option value="">{optionFacets.length ? "Tất cả hạng mục" : "Không có hạng mục trong danh sách hiện tại"}</option>
          {query.optionId && !optionFacets.some((facet) => facet.optionId === query.optionId) && <option value={query.optionId}>{selectedOptionName || "Hạng mục đã chọn"} (không còn trong danh sách)</option>}
          {optionFacets.map((facet) => <option key={facet.optionId} value={facet.optionId}>{facet.name} ({facet.count})</option>)}
        </FormSelect>
        <div className="application-filter-date"><AdminDatePicker id="admin-order-from-date" label="Từ ngày tạo" value={query.fromDate || ""} max={query.toDate || undefined} onChange={(value) => patch({ fromDate: value || undefined })} /></div>
        <div className="application-filter-date"><AdminDatePicker id="admin-order-to-date" label="Đến ngày tạo" value={query.toDate || ""} min={query.fromDate || undefined} onChange={(value) => patch({ toDate: value || undefined })} /></div>

      </AdminFilterBar>

      <AsyncState loading={loading} error={error} empty={!items.length} emptyMessage="Không có đơn hàng phù hợp." onRetry={() => void load()}>
        <div className="hidden md:block">
          <DataTable columns={columns} rows={items} rowKey={(order) => order._id} onRowClick={(order) => setDetailId(order._id)} minWidthClassName="min-w-[900px]" />
        </div>
        <div className="md:hidden"><OrderMobileList items={items} onOpen={setDetailId} /></div>
      </AsyncState>

      <Pagination page={query.page} totalPages={totalPages} onChange={(page) => setQuery((current) => ({ ...current, page }))} />

      {detailId && <AdminFeedbackDetailModal orderId={detailId} onClose={() => setDetailId(null)} />}
      {scanReport && <OrderScanModal report={scanReport} busy={processing} error={scanError} onClose={() => setScanReport(null)} onProcess={() => void processOrders()} />}
    </>
  );
}
