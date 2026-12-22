import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, ChevronRight, CircleCheck, ReceiptText, TicketPercent, Wallet } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AsyncState } from "@/components/common/AsyncState";
import { DashboardShell } from "@/components/common/DashboardShell";
import { useAuthStore } from "@/features/auth/store/auth.store";
import { formatCurrency } from "@/utils/currency";
import { getOrderStatusMeta } from "@/utils/orderStatus";
import { getCustomerDashboard, type DashboardOrder } from "../api/customerDashboard.api";
import { localDay, periodRange, periods, summarize } from "../utils/customerDashboard";

const panel = "min-w-0 rounded-2xl border border-outline-variant/30 bg-surface-container-lowest p-5 shadow-sm";
const field = "min-h-11 rounded-xl border border-outline-variant/60 bg-surface-container-lowest px-3 text-sm";
const heading = "text-lg font-bold tracking-tight";
const muted = "text-sm text-on-surface-variant";
const colors = ["#3525cd", "#0d9488", "#f59e0b", "#de5687", "#7991eb", "#64748b"];
const metrics = { spent: "Chi tiêu", count: "Đơn đã đặt", saved: "Tiết kiệm" };
const compact = new Intl.NumberFormat("vi-VN", { notation: "compact" });
const dateTime = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short",
});

export default function CustomerDashboardPage() {
  const userId = useAuthStore(state => state.user?.id);
  const [attempt, setAttempt] = useState(0);
  return (
    <DashboardShell role="CUSTOMER">
      <Dashboard key={userId + "-" + attempt} retry={() => setAttempt(attempt + 1)} />
    </DashboardShell>
  );
}

function Dashboard({ retry }: { retry: () => void }) {
  const [orders, setOrders] = useState<DashboardOrder[]>();
  const [failed, setFailed] = useState(false);
  const [now] = useState(Date.now);
  const today = localDay(now);
  const [period, setPeriod] = useState<keyof typeof periods>("month");
  const [custom, setCustom] = useState(() => periodRange("month", today, today));
  const first = orders?.at(-1);
  const [from, to] = period === "custom" ? custom
    : periodRange(period, today, first ? localDay(Date.parse(first.createdAt)) : today);
  const valid = [from, to].every(day => /^\d{4}-\d{2}-\d{2}$/.test(day)) && from <= to && to <= today && from >= "0001-01-01";

  useEffect(() => {
    const controller = new AbortController();
    getCustomerDashboard(controller.signal).then(setOrders).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, []);

  return (
    <div className="space-y-6 text-on-surface">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Tổng quan của tôi</h1>
          <p className={muted}>Theo dõi chi tiêu và lịch dịch vụ của bạn.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <CalendarDays size={20} className="text-primary" aria-hidden />
          <select aria-label="Kỳ thống kê" className={field} value={period}
            onChange={event => setPeriod(event.target.value as keyof typeof periods)}>
            {Object.entries(periods).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
          </select>
          {period === "custom" && ["Từ ngày", "Đến ngày"].map((label, i) => (
            <label key={label} className="flex items-center gap-2 text-sm">{label}
              <input type="date" className={field} max={today} value={custom[i]}
                onChange={event => setCustom(custom.map((date, index) => index === i ? event.target.value : date))} />
            </label>
          ))}
        </div>
      </div>
      <AsyncState loading={!orders && !failed} error={failed ? "Không tải được tổng quan của bạn." : undefined} onRetry={retry}>
        {!valid ? <p role="alert" className="text-error">Chọn khoảng ngày hợp lệ đến hôm nay.</p>
          : orders && <Overview data={summarize(orders, from, to, now)} />}
      </AsyncState>
    </div>
  );
}

type Summary = ReturnType<typeof summarize>;

function Overview({ data }: { data: Summary }) {
  const cards = [
    { label: "Tổng chi tiêu", value: formatCurrency(data.spent), icon: Wallet },
    { label: "Đơn đã đặt", value: data.count, icon: ReceiptText },
    { label: "Đơn hoàn thành", value: data.completed, icon: CircleCheck },
    { label: "Đã tiết kiệm", value: formatCurrency(data.saved), icon: TicketPercent },
  ];
  return (
    <>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {cards.map(({ label, value, icon: Icon }, index) => (
          <section key={label} className={index ? panel : "rounded-2xl bg-gradient-to-br from-primary to-indigo-500 p-5 text-on-primary"}>
            <div className="flex items-center justify-between gap-1 text-sm font-medium">{label}<Icon aria-hidden size={19} /></div>
            <p className="mt-4 text-xl font-bold tracking-tight tabular-nums [overflow-wrap:anywhere] md:text-2xl">{value}</p>
          </section>
        ))}
      </div>
      <p className={muted}>Đơn đặt tính theo ngày tạo. Chi tiêu và ưu đãi tính theo ngày hoàn thành, chỉ ghi nhận tiền đã thu sau hoàn tiền.</p>
      {!data.count && !data.completed ? (
        <div className={panel}>
          Chưa có đơn được đặt hoặc hoàn thành trong kỳ.{" "}
          <Link className="font-semibold text-primary" to="/customer/services">Khám phá dịch vụ →</Link>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-3">
          <Trend data={data} />
          <Distribution data={data} />
        </div>
      )}
      <div className="grid gap-5 lg:grid-cols-2">
        <section className={panel}>
          <h2 className={heading}>Dịch vụ thường dùng</h2>
          {!data.services.length && <p className={muted}>Chưa có dịch vụ hoàn thành trong kỳ.</p>}
          {data.services.map(item => (
            <div key={item.name} className="mt-4 text-sm">
              <div className="mb-2 flex justify-between gap-3"><span>{item.name}</span><strong className="shrink-0">{item.value} lần</strong></div>
              <div className="h-2 rounded-full bg-surface-container">
                <div className="h-full rounded-full bg-primary" style={{ width: item.value / data.services[0].value * 100 + "%" }} />
              </div>
            </div>
          ))}
        </section>
        <OrderList orders={data.upcoming} upcoming />
      </div>
      <OrderList orders={data.recent} />
    </>
  );
}

function Trend({ data }: { data: Summary }) {
  const [metric, setMetric] = useState<keyof typeof metrics>("spent");
  return (
    <section className={panel + " lg:col-span-2"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className={heading}>Xu hướng theo {data.unit}</h2>
        <select className={field} aria-label="Chỉ số biểu đồ" value={metric}
          onChange={event => setMetric(event.target.value as keyof typeof metrics)}>
          {Object.entries(metrics).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select>
      </div>
      <p className={muted}>Trung bình mỗi đơn hoàn thành · {formatCurrency(data.average)}</p>
      <div className="mt-5 h-60">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data.series} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="spending" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={colors[0]} stopOpacity={0.24} />
                <stop offset="100%" stopColor={colors[0]} stopOpacity={0.01} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} strokeDasharray="4 4" strokeOpacity={0.45} />
            <XAxis dataKey="label" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={20} />
            <YAxis tickFormatter={value => compact.format(value)} allowDecimals={false} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
            <Tooltip formatter={value => metric === "count" ? value + " đơn" : formatCurrency(Number(value))} />
            <Area name={metrics[metric]} dataKey={metric} stroke={colors[0]} strokeWidth={3}
              fill="url(#spending)" dot={data.series.length <= 12} isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

function Distribution({ data }: { data: Summary }) {
  const items = data.categories.slice(0, 5);
  if (data.categories.length > 5) items.push({
    name: "Còn lại", value: data.categories.slice(5).reduce((sum, item) => sum + item.value, 0),
  });
  const stops = items.map(({ value }, i) => {
    const start = items.slice(0, i).reduce((sum, item) => sum + item.value, 0);
    return colors[i] + " " + start / data.spent * 100 + "% " + (start + value) / data.spent * 100 + "%";
  });
  return (
    <section className={panel}>
      <h2 className={heading}>Phân bổ chi tiêu</h2>
      {!items.length ? <p className={muted}>Chưa có chi tiêu trong kỳ.</p> : (
        <>
          <div aria-hidden className="mx-auto my-5 grid size-36 place-items-center rounded-full"
            style={{ background: "conic-gradient(" + stops.join(",") + ")" }}>
            <div className="grid size-24 place-items-center rounded-full bg-surface-container-lowest text-sm font-bold">
              {data.categories.length} nhóm
            </div>
          </div>
          {items.map((item, i) => (
            <div key={i} className="mt-2 flex items-center gap-2 text-xs">
              <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: colors[i] }} />
              <span className="mr-auto">{item.name}</span>
              <strong>{formatCurrency(item.value)}</strong>
              <span>{Math.round(item.value / data.spent * 100)}%</span>
            </div>
          ))}
        </>
      )}
    </section>
  );
}

function OrderList({ orders, upcoming = false }: { orders: DashboardOrder[]; upcoming?: boolean }) {
  return (
    <section className={panel}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className={heading}>{upcoming ? "Lịch sắp tới · mọi kỳ" : "Đơn đặt gần đây trong kỳ"}</h2>
        <Link to="/customer/bookings" className="text-sm font-semibold text-primary">Tất cả đơn →</Link>
      </div>
      {!orders.length && <p className={muted}>{upcoming ? "Bạn chưa có lịch hẹn sắp tới." : "Chưa có đơn đặt trong kỳ."}</p>}
      {orders.map(order => (
        <Link key={order.id} to={"/customer/bookings/" + order.id}
          className="flex items-center gap-3 border-t border-outline-variant/25 py-4 text-sm hover:text-primary">
          <div className="mr-auto">
            <strong>{order.service}</strong>
            <p className={muted}>{dateTime.format(new Date(upcoming ? order.scheduledAt! : order.createdAt))}</p>
          </div>
          <div className="text-right">
            {order.completedAt && <strong>{formatCurrency(order.spent)}</strong>}
            <p className="text-xs text-on-surface-variant">{getOrderStatusMeta(order.status).label}</p>
          </div>
          <ChevronRight className="shrink-0" size={16} aria-hidden />
        </Link>
      ))}
    </section>
  );
}
