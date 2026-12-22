import { test } from 'node:test';
import assert from 'node:assert/strict';

import { isWithinScheduledBookingHours } from '../src/features/booking/components/step2Helpers.ts';

test('CUSTOMER: giờ hẹn trên giao diện chỉ hợp lệ từ 08:00 đến 21:00', (context) => {
  for (const [time, expected] of [['07:59', false], ['08:00', true], ['21:00', true], ['21:01', false], ['8:00', false]]) {
    const actual = isWithinScheduledBookingHours(time);
    context.diagnostic(`Giờ nhập ${time} | Thực tế: ${actual} | Mong đợi: ${expected}`);
    assert.equal(actual, expected, `Giờ nhập ${time}`);
  }
});
