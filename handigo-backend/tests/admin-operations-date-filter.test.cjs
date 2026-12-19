const { test } = require('node:test');
const assert = require('node:assert/strict');
require('ts-node/register/transpile-only');

const { adminOperationsQuerySchema } = require('../src/validations/dashboard.validator');

test('ADMIN: bộ lọc bao trọn ngày nhuận theo giờ Việt Nam', (context) => {
  const input = { fromDate: '2024-02-29', toDate: '2024-02-29' };
  const range = adminOperationsQuerySchema.parse(input);
  const actualStart = range.fromDate.toISOString();
  const actualEnd = range.toDate.toISOString();
  const expectedStart = '2024-02-28T17:00:00.000Z';
  const expectedEnd = '2024-02-29T16:59:59.999Z';

  context.diagnostic(`Ngày đầu vào ${input.fromDate} | Bắt đầu thực tế: ${actualStart} | Mong đợi: ${expectedStart}`);
  context.diagnostic(`Ngày đầu vào ${input.toDate} | Kết thúc thực tế: ${actualEnd} | Mong đợi: ${expectedEnd}`);
  assert.equal(actualStart, expectedStart);
  assert.equal(actualEnd, expectedEnd);
});

test('ADMIN: bộ lọc từ chối ngày không tồn tại và khoảng ngày đảo ngược', (context) => {
  for (const query of [
    { fromDate: '2026-02-30' },
    { fromDate: '2026-12-15', toDate: '2026-12-14' },
  ]) {
    const actual = adminOperationsQuerySchema.safeParse(query).success;
    const input = JSON.stringify(query);
    context.diagnostic(`${input} | Thực tế: success=${actual} | Mong đợi: success=false`);
    assert.equal(actual, false, input);
  }
});
