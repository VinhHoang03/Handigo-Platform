const { test } = require('node:test');
const assert = require('node:assert/strict');
require('ts-node/register/transpile-only');

const { createOrderSchema } = require('../src/validations/order.validator');

test('CUSTOMER: dữ liệu đặt dịch vụ hợp lệ được chuẩn hóa, số lượng 0 bị từ chối', (context) => {
  const payload = {
    serviceId: '100000000000000000000001',
    addressId: '100000000000000000000002',
    selectedOptions: [{ optionId: '100000000000000000000003', quantity: '2' }],
    paymentMethod: 'cash',
  };

  const parsed = createOrderSchema.parse(payload);
  context.diagnostic(`Số lượng đầu vào ${JSON.stringify(payload.selectedOptions[0].quantity)} | Thực tế: ${JSON.stringify(parsed.selectedOptions[0].quantity)} | Mong đợi: 2 (kiểu số)`);
  assert.deepEqual(parsed, {
    ...payload,
    selectedOptions: [{ optionId: '100000000000000000000003', quantity: 2 }],
  });

  const invalid = createOrderSchema.safeParse({
    ...payload,
    selectedOptions: [{ ...payload.selectedOptions[0], quantity: 0 }],
  });
  context.diagnostic(`Số lượng đầu vào 0 | Thực tế: success=${invalid.success} | Mong đợi: success=false`);
  assert.equal(invalid.success, false);
  const actualPath = invalid.error.issues[0].path;
  const expectedPath = ['selectedOptions', 0, 'quantity'];
  context.diagnostic(`Vị trí lỗi | Thực tế: ${actualPath.join('.')} | Mong đợi: ${expectedPath.join('.')}`);
  assert.deepEqual(actualPath, expectedPath);
});
