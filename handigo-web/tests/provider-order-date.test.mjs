import { test } from 'node:test';
import assert from 'node:assert/strict';

import { getOrderDate } from '../src/features/provider/components/home/providerHome.utils.ts';

const order = {
  scheduledAt: '2030-01-17T10:00:00+07:00',
  schedule: { expectedStartAt: '2030-01-16T08:00:00+07:00' },
  createdAt: '2030-01-15T09:00:00+07:00',
};

test('PROVIDER: lịch hiển thị đơn theo ngày hẹn khi đơn bắt đầu sớm', (context) => {
  const actual = getOrderDate(order).toISOString();
  const expected = '2030-01-17T03:00:00.000Z';
  context.diagnostic(`Ngày hẹn ${order.scheduledAt} | Thực tế: ${actual} | Mong đợi: ${expected}`);
  assert.equal(actual, expected);
});

test('PROVIDER: khi thiếu ngày hẹn, dùng giờ dự kiến rồi đến ngày tạo', (context) => {
  const withoutAppointment = { ...order, scheduledAt: undefined };
  const cases = [
    [`Thiếu ngày hẹn, giờ dự kiến ${order.schedule.expectedStartAt}`, withoutAppointment, '2030-01-16T01:00:00.000Z'],
    [`Thiếu ngày hẹn và giờ dự kiến, ngày tạo ${order.createdAt}`, { ...withoutAppointment, schedule: null }, '2030-01-15T02:00:00.000Z'],
  ];
  for (const [label, input, expected] of cases) {
    const actual = getOrderDate(input).toISOString();
    context.diagnostic(`${label} | Thực tế: ${actual} | Mong đợi: ${expected}`);
    assert.equal(actual, expected);
  }
});
