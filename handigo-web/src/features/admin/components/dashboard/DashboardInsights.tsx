import { useEffect, useRef, type ReactNode } from "react";
import { AsyncState } from "@/components/common/AsyncState";
import { useAdminRead } from "../../hooks/useAdminRead";
import { adminDashboardApi } from "../../api/adminDashboard.api";
import type { AdminDashboardInsights } from "../../types/adminDashboard.types";
import { DashboardPendingWork } from "./DashboardPendingWork";
import { AdminToastNotice } from '../shared/AdminToastNotice';


export function DashboardInsights({ fromDate, toDate, summary, refreshToken }: { fromDate?: string; toDate?: string; summary?: (data: AdminDashboardInsights | null) => ReactNode; refreshToken?: unknown }) {
  const monthly = Boolean(fromDate?.endsWith("-01") && toDate === new Date(Date.UTC(Number(fromDate.slice(0, 4)), Number(fromDate.slice(5, 7)), 0)).toISOString().slice(0, 10));
  const requestKey = String(fromDate) + ":" + String(toDate);
  const state = useAdminRead(requestKey, signal => adminDashboardApi.insights({ fromDate, toDate }, signal), { delay: 0, errorMessage: "Không thể tải thông tin vận hành. Vui lòng thử lại." });
  const data = state.dataKey === requestKey ? state.data : null;
  const { loading, error, reload: load } = state;
  // Nút "Làm mới" ở đầu trang tạo số liệu mới; phần vận hành tải lại theo, khỏi cần nút riêng.
  const seenToken = useRef(refreshToken);
  useEffect(() => {
    if (seenToken.current === refreshToken) return;
    seenToken.current = refreshToken;
    load();
  }, [refreshToken, load]);

  return <section className="min-w-0 space-y-5" aria-label="Thông tin vận hành bổ sung">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 flex-wrap items-center gap-2"><h2 className="text-title-lg font-bold">Thông tin vận hành</h2><span className="rounded-full border border-success/25 bg-success/10 px-2 py-1 text-xs text-success">{monthly ? "Tháng đang xem" : "Theo ngày chọn"}</span></div>
    </div>
    {data && <AdminToastNotice message={error} />}
    <DashboardPendingWork data={data?.pendingWork}>{summary?.(data)}</DashboardPendingWork>
    <AsyncState loading={loading && !data} error={!data ? error : ""} onRetry={() => void load()} empty={!data}>
      {null}
    </AsyncState>
  </section>;
}
