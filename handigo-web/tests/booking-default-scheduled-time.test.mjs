import { test } from 'node:test';
import assert from 'node:assert/strict';

import { getDefaultScheduledAt } from '../src/features/booking/components/step2Helpers.ts';

test('CUSTOMER: trước giờ mở cửa chọn 08:00 hôm nay, sau giờ đóng cửa chọn 08:00 ngày mai', (context) => {
  const cases = [
    ['07:59', new Date(2030, 0, 17, 7, 59), '2030-01-17T08:00:00'],
    ['21:01', new Date(2030, 0, 17, 21, 1), '2030-01-18T08:00:00'],
  ];
  for (const [time, input, expected] of cases) {
    const actual = getDefaultScheduledAt(input);
    context.diagnostic(`Giờ máy ${time} ngày 17/01/2030 | Thực tế: ${actual} | Mong đợi: ${expected}`);
    assert.equal(actual, expected);
  }
});
