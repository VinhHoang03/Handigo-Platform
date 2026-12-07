import { FormSelect } from "@/components/common/FormSelect";
import { AdminPageTitle, AdminRefreshButton } from "@/features/admin/components/shared/AdminPageHeader";
import { AutomaticReviewControl } from "../ai/AutomaticReviewControl";
import { useToastFeedback } from "@/components/common/Toast";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AsyncState } from "@/components/common/AsyncState";
import { DashboardShell } from "@/components/common/DashboardShell";
import { Pagination } from "@/components/common/Pagination";
import { DataTable } from "@/components/common/dashboard/DataTable";
import { TableSkeleton } from "@/components/common/dashboard/TableSkeleton";
import { TableToolbar } from "@/components/common/dashboard/TableToolbar";
import { getErrorMessage } from "@/utils/apiError";
import { adminCasesApi, type AdminReportQuery, type ViolationQuery } from "../api/adminCases.api";
import { CaseDetailModal } from "../components/cases/CaseDetailModal";
import { CaseTabs } from "../components/cases/CaseTabs";
import { caseTableColumns } from "../components/cases/case-table-columns";
import type { AdminCaseTab, CaseRow } from "../components/cases/case-detail.types";
import { CASE_STATUS_LABELS, CASE_STATUS_OPTIONS } from "../components/cases/case-status.constants";
import { useCaseDetailController } from "../components/cases/useCaseDetailController";
import { ViolationFormModal } from "../components/cases/ViolationFormModal";

export default function AdminCasesPage() {
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<AdminCaseTab>(() => params.get('tab') === 'violations' ? 'violations' : 'reports');
  const [query, setQuery] = useState<AdminReportQuery>({ page: 1, limit: 10, reportType: params.get("reportType") === "service_quality" ? "service_quality" : undefined });
  const [items, setItems] = useState<CaseRow[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [, setError] = useToastFeedback<string>("", "error");
  // Chỉ lỗi tải danh sách mới thay bảng; lỗi thao tác không xóa dữ liệu đang xem.
  const [loadError, setLoadError] = useState("");

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(""); setLoadError("");
      const result = tab === "reports"
          ? await adminCasesApi.reports(query)
          : await adminCasesApi.violations(query as ViolationQuery);
      setItems(result.items);
      setTotalPages(result.pagination.totalPages || 1);
    } catch (requestError) {
      const loadMessage = getErrorMessage(requestError, "Không thể tải hàng đợi xử lý.");
      setError(loadMessage); setLoadError(loadMessage);
    } finally {
      setLoading(false);
    }
  }, [query, setError, tab]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timeoutId);
  }, [load]);

  const detail = useCaseDetailController(tab, load, setError);
  const openInitialDetail = useRef(detail.openDetail);
  useEffect(() => { openInitialDetail.current = detail.openDetail; });
  const initialReportId = params.get('tab') === 'reports' ? params.get('reportId') : null;
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active && initialReportId && /^[a-f\d]{24}$/i.test(initialReportId)) return openInitialDetail.current(initialReportId);
    });
    return () => { active = false; };
  }, [initialReportId]);

  const switchTab = (nextTab: AdminCaseTab) => {
    setTab(nextTab);
    setQuery({ page: 1, limit: 10 });
    setItems([]);
    detail.setSelected(null);
  };

  return (
    <DashboardShell role="ADMIN">
      <header className="admin-page-header">
        <div>
          <AdminPageTitle title="Báo cáo và vi phạm" />
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {tab === "reports" && <AutomaticReviewControl feature="complaint_summary" onClose={() => void load()} />}
          <AdminRefreshButton onRefresh={() => void load()} loading={loading} />
        </div>
      </header>

      <CaseTabs tab={tab} onSwitch={switchTab} />

      <TableToolbar
        fieldsClassName={tab === "reports" ? "sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]" : "sm:grid-cols-2"}
        search={{
          value: query.keyword || "",
          onChange: (value) => setQuery((current) => ({ ...current, page: 1, keyword: value || undefined })),
          placeholder: "Tìm theo tiêu đề hoặc nội dung...",
          disabled: tab === "violations",
        }}
        filters={
          <>
          {tab === "reports" && <FormSelect id="admin-case-type" label="Loại báo cáo" value={query.reportType || ""} onValueChange={(value) => setQuery(current => ({ ...current, page: 1, reportType: value || undefined }))}><option value="">Tất cả loại báo cáo</option><option value="service_quality">Chất lượng dịch vụ</option></FormSelect>}
          <FormSelect id="admin-case-status" label="Trạng thái" value={query.status || ""} onValueChange={(value) => setQuery((current) => ({ ...current, page: 1, status: value || undefined }))}>
            <option value="">Tất cả trạng thái</option>
            {CASE_STATUS_OPTIONS[tab].map((status) => (
              <option key={status} value={status}>{CASE_STATUS_LABELS[status] || status}</option>
            ))}
          </FormSelect>
          </>
        }
      />

      <AsyncState loading={loading} error={loadError} onRetry={load} skeleton={<TableSkeleton columns={caseTableColumns.length} rowCount={query.limit || 10} />}>
        <DataTable
          columns={caseTableColumns}
          onRowClick={(item) => void detail.openDetail(item._id)}
          rows={items}
          rowKey={(item) => item._id}
          emptyState={<div className="p-10 text-center text-on-surface-variant">Không có hồ sơ phù hợp.</div>}
          minWidthClassName="min-w-[900px]"
        />
      </AsyncState>
      <Pagination page={query.page || 1} totalPages={totalPages} onChange={(page) => setQuery((current) => ({ ...current, page }))} />

      <CaseDetailModal
        open={Boolean(detail.selected) || detail.detailLoading}
        detailLoading={detail.detailLoading}
        selected={detail.selected}
        selectedTitle={detail.selectedTitle}
        detailEvidence={detail.detailEvidence}
        busy={detail.busy}
        onReviewBusyChange={detail.setBusy}
        onReverifyReport={detail.onReverifyReport}
        onOpenViolationForm={detail.openViolationForm}
        onClose={() => {
          detail.closeDetail();
          if (initialReportId) setParams(current => { current.delete("reportId"); return current; }, { replace: true });
        }}
        onAIUpdated={() => { if (detail.selected?.kind === "report") void detail.openDetail(detail.selected.item._id); void load(); }}
      />

      {detail.violationSource && (
        <ViolationFormModal
          open
          {...detail.violationSource}
          onClose={() => detail.setViolationSource(null)}
          onCreated={() => { detail.setSelected(null); void load(); }}
        />
      )}
    </DashboardShell>
  );
}
