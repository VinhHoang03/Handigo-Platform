import { ArrowRight, CircleCheck, ListChecks } from "lucide-react";
import { AsyncState } from "@/components/common/AsyncState";
import { Skeleton, SkeletonRegion } from "@/components/common/Skeleton";
import { ORDER_STATUS_ORDER, orderStatusLabels, orderStatusTones, type OrderStatus } from "@/utils/orderStatus";
import { toneTextClasses } from "@/utils/statusTone";
import { adminDashboardApi } from "../../api/adminDashboard.api";
import { adminOrdersApi } from "../../api/adminOrders.api";
import { useAdminRead } from "../../hooks/useAdminRead";
import type { currentDashboardMonth } from "../dashboard/dashboard-period";

const number = new Intl.NumberFormat("vi-VN");
const quickFilterClass = "inline-flex min-h-10 min-w-0 items-center justify-between gap-2 rounded-lg border border-outline-variant/45 px-3 py-1.5 text-left text-xs font-semibold text-on-surface-variant hover:border-primary/40 hover:bg-surface-container-low focus-visible:outline-2 focus-visible:outline-primary aria-pressed:border-primary/50 aria-pressed:bg-primary/10 aria-pressed:text-primary";

interface OrderQuickOverviewProps {
  month: ReturnType<typeof currentDashboardMonth>;
  revision: number;
  selectedStatus: string | null;
  scanning: boolean;
  onFilter: (status?: OrderStatus) => void;
  onOpenOrder: (id: string) => void;
  onScan: () => void;
}

export function OrderQuickOverview({
  month, revision, selectedStatus, scanning, onFilter, onOpenOrder, onScan,
}: OrderQuickOverviewProps) {
  const key = `${month.fromDate}:${revision}`;
  const monthly = useAdminRead(
    key,
    async (signal) => (await adminOrdersApi.facets({ ...month, page: 1, limit: 1 }, signal)).status,
    { delay: 0, errorMessage: "Không thể tải số đơn trong tháng." },
  );
  const attention = useAdminRead(
    key,
    (signal) => adminDashboardApi.insights(month, signal),
    { delay: 0, errorMessage: "Không thể tải số đơn quá hạn." },
  );
  const counts = monthly.dataKey === key ? monthly.data : null;
  const insight = attention.dataKey === key ? attention.data : null;
  const overdueCount = insight?.attentionOrders.overdue;
  const overdueOrders = insight?.attentionOrders.items.filter((order) =>
    order.status === "in_progress" &&
    order.expectedAt && Date.parse(order.expectedAt) <= Date.parse(insight.asOf),
  ).slice(0, 3) ?? [];
  const [year, monthNumber] = month.fromDate.split("-");

  return (
    <section aria-label="Xem nhanh đơn hàng" className="grid min-w-0 rounded-2xl border border-outline-variant/40 bg-surface-container-lowest xl:grid-cols-[minmax(0,7fr)_minmax(0,3fr)]">
      <div className="min-w-0 p-4">
        <h2 className="text-base font-bold">Đơn tạo trong tháng {Number(monthNumber)}/{year}</h2>
        <div className="mt-3">
          <AsyncState loading={monthly.loading} error={monthly.error} onRetry={monthly.reload}
            skeleton={<SkeletonRegion label="Đang tải số đơn trong tháng"><Skeleton className="h-16 w-full motion-reduce:animate-none" /></SkeletonRegion>}>
            {counts && (
              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap" role="group" aria-label="Lọc đơn tạo trong tháng">
                <button type="button" aria-pressed={selectedStatus === ""} className={quickFilterClass} onClick={() => onFilter()}>
                  <span>Tất cả đơn</span>
                  <span className="text-sm font-bold tabular-nums text-primary">{number.format(Object.values(counts).reduce((total, count) => total + count, 0))}</span>
                </button>
                {ORDER_STATUS_ORDER.map((status) => (
                  <button key={status} type="button" aria-pressed={selectedStatus === status} className={quickFilterClass} onClick={() => onFilter(status)}>
                    <span>{orderStatusLabels[status]}</span>
                    <span className={`text-sm font-bold tabular-nums ${counts[status] ? toneTextClasses[orderStatusTones[status]] : "text-on-surface-variant"}`}>{number.format(counts[status] ?? 0)}</span>
                  </button>
                ))}
              </div>
            )}
          </AsyncState>
        </div>
      </div>
      <div className="min-w-0 border-t border-outline-variant/40 p-4 xl:border-l xl:border-t-0">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h2 className="text-base font-bold">Quá hạn thực hiện</h2>
          <button type="button" className="inline-flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-primary hover:bg-primary/8 focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50" disabled={scanning} onClick={onScan} aria-busy={scanning}>
            <ListChecks aria-hidden="true" size={16} />
            {scanning ? "Đang quét đơn…" : "Quét đơn"}
          </button>
        </div>
        <div className="mt-2">
          <AsyncState loading={attention.loading} error={attention.error} onRetry={attention.reload}
            skeleton={<SkeletonRegion label="Đang tải số đơn quá hạn"><Skeleton className="h-8 w-28 motion-reduce:animate-none" /></SkeletonRegion>}>
            {overdueCount === 0 && (
              <p className="flex items-center gap-2 text-sm text-on-surface-variant">
                <CircleCheck size={16} className="shrink-0 text-success" aria-hidden="true" />
                Không có đơn quá hạn
              </p>
            )}
            {overdueCount !== undefined && overdueCount > 0 && (
              <>
                <p className="text-sm text-on-surface-variant"><strong className="mr-1 text-2xl tabular-nums text-error">{number.format(overdueCount)}</strong> đơn cần theo dõi</p>
                {overdueOrders.length > 0 && (
                  <ul className="mt-2 divide-y divide-outline-variant/40" aria-label="Đơn quá hạn có thể mở nhanh">
                    {overdueOrders.map((order) => (
                      <li key={order.id}>
                        <button type="button" className="flex min-h-9 w-full items-center justify-between gap-2 rounded-lg text-left text-xs font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary"
                          onClick={() => onOpenOrder(order.id)}>
                          <span className="break-all">{order.orderCode}</span>
                          <ArrowRight size={14} className="shrink-0" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </AsyncState>
        </div>
      </div>
    </section>
  );
}
