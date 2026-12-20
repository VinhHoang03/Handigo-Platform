const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const source = fs.readFileSync(require.resolve("../src/features/customer/utils/customerDashboard.ts"), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const dashboard = {};
new Function("exports", outputText)(dashboard);
const { summarize, localDay, periodRange } = dashboard;

test("Kỳ thống kê theo giờ Việt Nam, qua năm và tháng nhuận", () => {
  assert.equal(localDay(Date.parse("2025-12-31T17:00:00Z")), "2026-01-01");
  assert.deepEqual(periodRange("previous", "2026-01-01"), ["2025-12-01", "2025-12-31"]);
  assert.deepEqual(periodRange("previous", "2024-03-12"), ["2024-02-01", "2024-02-29"]);
  assert.deepEqual(periodRange("quarter", "2026-05-12"), ["2026-04-01", "2026-05-12"]);
  assert.equal(summarize([], "2025-01-01", "2025-12-31", 0).series.length, 12);
});

test("Tách ngày đặt khỏi ngày hoàn thành và giữ lịch tương lai ngoài kỳ", () => {
  const order = { service: "Sửa điện", category: "Điện", spent: 75000, saved: 10000,
    createdAt: "2025-12-31T16:00:00Z", completedAt: "2025-12-31T17:00:00Z" };
  const future = { ...order, createdAt: "2026-01-02", completedAt: null, scheduledAt: "2026-02-01" };
  const data = summarize([future, order], "2026-01-01", "2026-01-31", Date.parse("2026-01-30"));
  assert.equal(data.count, 1);
  assert.equal(data.completed, 1);
  assert.equal(data.series[0].spent, 75000);
  assert.equal(data.series[1].count, 1);
  assert.equal(data.saved, 10000);
  assert.equal(data.average, 75000);
  assert.equal(data.categories[0].value, 75000);
  assert.deepEqual(data.upcoming, [future]);
  assert.deepEqual(data.recent, [future]);
});
