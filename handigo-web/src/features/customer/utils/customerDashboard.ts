import type { DashboardOrder } from "../api/customerDashboard.api";

const dayMs = 86400000;
export const localDay = (time: number) => new Date(time + 7 * 3600000).toISOString().slice(0, 10);
const iso = (time: number) => new Date(time).toISOString().slice(0, 10);

export const periods = {
  month: "Tháng này", previous: "Tháng trước", quarter: "Quý này",
  year: "Năm nay", lastYear: "Năm trước", all: "Toàn bộ thời gian", custom: "Tùy chọn",
};

export function periodRange(period: keyof typeof periods, today: string, earliest: string) {
  const date = new Date(today);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const start = (m: number) => iso(Date.UTC(year, m, 1));
  switch (period) {
    case "previous": return [start(month - 1), iso(Date.UTC(year, month, 0))];
    case "quarter": return [start(month - month % 3), today];
    case "year": return [start(0), today];
    case "lastYear": return [start(-12), iso(Date.UTC(year, 0, 0))];
    case "all": return [earliest, today];
    default: return [start(month), today];
  }
}

function rank(values: Map<string, number>) {
  return Array.from(values, ([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
}

export function summarize(orders: DashboardOrder[], from: string, to: string, now: number) {
  const start = Date.parse(from);
  const end = Date.parse(to);
  const days = (end - start) / dayMs + 1;
  const unit = days <= 31 ? "ngày" : days <= 100 ? "tuần" : days <= 730 ? "tháng" : "năm";
  function bucket(day: string) {
    if (unit === "năm") return day.slice(0, 4);
    if (unit === "tháng") return day.slice(0, 7);
    if (unit === "tuần") return iso(start + Math.floor((Date.parse(day) - start) / (7 * dayMs)) * 7 * dayMs);
    return day;
  }
  const series = new Map<string, { label: string; spent: number; saved: number; count: number }>();
  for (let time = start; time <= end;) {
    const key = bucket(iso(time));
    series.set(key, { label: key.split("-").reverse().join("/"), spent: 0, saved: 0, count: 0 });
    const date = new Date(time);
    if (unit === "năm") time = date.setUTCFullYear(date.getUTCFullYear() + 1, 0, 1);
    else if (unit === "tháng") time = date.setUTCMonth(date.getUTCMonth() + 1, 1);
    else time += dayMs * (unit === "tuần" ? 7 : 1);
  }
  let count = 0, completed = 0, spent = 0, saved = 0;
  const categories = new Map<string, number>();
  const services = new Map<string, number>();
  const recent: DashboardOrder[] = [];
  const upcoming: DashboardOrder[] = [];
  for (const order of orders) {
    if (order.scheduledAt && Date.parse(order.scheduledAt) >= now) upcoming.push(order);
    const created = localDay(Date.parse(order.createdAt));
    if (created >= from && created <= to) {
      count++;
      series.get(bucket(created))!.count++;
      if (recent.length < 5) recent.push(order);
    }
    if (!order.completedAt) continue;
    const day = localDay(Date.parse(order.completedAt));
    if (day < from || day > to) continue;
    const point = series.get(bucket(day))!;
    point.spent += order.spent;
    point.saved += order.saved;
    spent += order.spent;
    saved += order.saved;
    completed++;
    if (order.spent) categories.set(order.category, (categories.get(order.category) ?? 0) + order.spent);
    services.set(order.service, (services.get(order.service) ?? 0) + 1);
  }
  upcoming.sort((a, b) => Date.parse(a.scheduledAt!) - Date.parse(b.scheduledAt!));
  return {
    count, completed, spent, saved, average: completed ? Math.round(spent / completed) : 0,
    categories: rank(categories), services: rank(services).slice(0, 5), recent,
    upcoming: upcoming.slice(0, 3), series: [...series.values()], unit,
  };
}
