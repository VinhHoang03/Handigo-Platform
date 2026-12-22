const { test } = require('node:test');
const assert = require('node:assert/strict');
require('ts-node/register/transpile-only');

const { compareMetric } = require('../src/services/adminDashboardMetrics');

test('ADMIN: tỷ lệ thay đổi có giá trị null khi kỳ trước bằng 0', (context) => {
  for (const expected of [
    { current: 15, previous: 10, changePercent: 50 },
    { current: 10, previous: 0, changePercent: null },
  ]) {
    const { current, previous, changePercent } = expected;
    const actual = compareMetric(current, previous);
    context.diagnostic(`Kỳ trước ${previous}, kỳ hiện tại ${current} | Thực tế: ${actual.changePercent} | Mong đợi: ${changePercent}`);
    assert.deepEqual(actual, expected);
  }
});
