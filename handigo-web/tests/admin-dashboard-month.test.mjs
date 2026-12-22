import { test } from 'node:test';
import assert from 'node:assert/strict';

import { currentDashboardMonth } from '../src/features/admin/components/dashboard/dashboard-period.ts';

test('ADMIN: tháng 2 năm nhuận có ngày kết thúc là 29', (context) => {
  const input = '2024-02-15T00:00:00Z';
  const actual = currentDashboardMonth(new Date(input));
  const expected = { fromDate: '2024-02-01', toDate: '2024-02-29' };
  context.diagnostic(`${input} | Thực tế: ${actual.fromDate} đến ${actual.toDate} | Mong đợi: ${expected.fromDate} đến ${expected.toDate}`);
  assert.deepEqual(actual, expected);
});

test('ADMIN: bộ lọc mặc định chuyển năm theo giờ Việt Nam', (context) => {
  const input = '2026-12-31T18:00:00Z';
  const actual = currentDashboardMonth(new Date(input));
  const expected = { fromDate: '2027-01-01', toDate: '2027-01-31' };
  context.diagnostic(`${input} | Thực tế: ${actual.fromDate} đến ${actual.toDate} | Mong đợi: ${expected.fromDate} đến ${expected.toDate}`);
  assert.deepEqual(actual, expected);
});
