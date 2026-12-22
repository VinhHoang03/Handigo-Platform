import { Link } from "react-router-dom";
import { DashboardShell } from "@/components/common/DashboardShell";
import { Pagination } from "@/components/common/Pagination";
import { chartMoney } from "@/components/common/chart";
import { ProviderIncomeChart } from "../components/home/ProviderIncomeChart";
import { useProviderRevenue } from "../components/home/useProviderRevenue";

const methods = { cash: "Tiền mặt", direct: "Khách trả trực tiếp", wallet: "Ví Handigo", bank: "Chuyển khoản" };
const date = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh",
});

export default function ProviderIncomePage() {
  const data = useProviderRevenue(10);
  const totals = data.report?.completedOrders;
  const history = data.report?.recentTransactions;
  return (
    <DashboardShell role="PROVIDER">
      <div className="space-y-gutter">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold text-on-surface">Thu nhập</h1>
          <Link className="font-semibold text-primary" to="/provider/wallet">Xem ví Handigo</Link>
        </header>
        <ProviderIncomeChart data={data} />
        {!data.isLoadingEarnings && !data.earningsError && totals && history && (
          <section className="rounded-xl border border-outline-variant/20 bg-surface-container-lowest p-5 shadow-sm">
            <h2 className="text-title-lg font-bold text-on-surface">Thu nhập theo đơn</h2>
            <p className="text-sm text-on-surface-variant">{totals.count} đơn đã quyết toán · {data.revenueRange.label}</p>
            <dl className="my-5 grid gap-4 rounded-xl bg-surface-container-low p-4 sm:grid-cols-3">
              <div><dt>Phí nền tảng</dt><dd className="font-bold">{chartMoney.format(totals.grossAmount - totals.amount)}</dd></div>
              {totals.directAmount !== undefined && <>
                <div><dt>Thu nhập qua ví</dt><dd className="font-bold">{chartMoney.format(totals.amount - totals.directAmount)}</dd></div>
                <div><dt>Thu nhập trực tiếp</dt><dd className="font-bold">{chartMoney.format(totals.directAmount)}</dd></div>
              </>}
            </dl>
            {!history.items.length && <p className="py-6 text-center text-on-surface-variant">Chưa có đơn đã quyết toán trong kỳ này.</p>}
            <div className="divide-y divide-outline-variant/20">
              {history.items.map(({ relatedOrderId, metadata, amount, createdAt }) => (
                <details key={relatedOrderId} className="py-4">
                  <summary className="cursor-pointer text-primary">
                    <span className="font-semibold text-on-surface">{metadata.serviceName || "Đơn dịch vụ"}</span>
                    <span className="ml-3 font-bold tabular-nums sm:float-right">{chartMoney.format(amount)}</span>
                    <span className="mt-1 block text-sm text-on-surface-variant">
                      {metadata.orderCode} · {date.format(new Date(createdAt))} · {methods[metadata.paymentMethod]}
                    </span>
                  </summary>
                  <div className="mt-3 space-y-2 rounded-xl bg-surface-container-low p-4 text-sm">
                    <p>Giá trị dịch vụ <strong>{chartMoney.format(metadata.grossAmount)}</strong></p>
                    <p>Phí nền tảng <strong>{chartMoney.format(metadata.platformFee)}</strong></p>
                    {metadata.directAmount !== undefined && metadata.directAmount > 0 && metadata.directAmount < amount && (
                      <p>Trong đó khách trả trực tiếp <strong>{chartMoney.format(metadata.directAmount)}</strong></p>
                    )}
                    <Link className="inline-block font-semibold text-primary" to={`/provider/orders/${relatedOrderId}`}>Xem đơn hàng</Link>
                  </div>
                </details>
              ))}
            </div>
            <Pagination page={history.pagination.page} totalPages={history.pagination.totalPages} onChange={data.changePage} />
          </section>
        )}
      </div>
    </DashboardShell>
  );
}
