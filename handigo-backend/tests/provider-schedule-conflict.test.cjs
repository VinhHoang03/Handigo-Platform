const { test } = require('node:test');
const assert = require('node:assert/strict');
require('ts-node/register/transpile-only');

const { intervalsConflict } = require('../src/utils/bookingPolicy');

const atVietnamTime = (time) => new Date(`2030-01-17T${time}:00+07:00`);

test('PROVIDER: lịch mở lại khi đủ dự phòng và thời gian di chuyển', (context) => {
  const first = {
    start: atVietnamTime('09:00').getTime(),
    end: atVietnamTime('10:00').getTime(),
    bufferMinutes: 15,
    travelMinutes: 20,
  };
  const second = {
    start: atVietnamTime('10:34').getTime(),
    end: atVietnamTime('11:34').getTime(),
    bufferMinutes: 0,
    travelMinutes: 10,
  };
  const atBoundary = {
    ...second,
    start: atVietnamTime('10:35').getTime(),
    end: atVietnamTime('11:35').getTime(),
  };

  const cases = [
    ['Đơn sau bắt đầu lúc 10:34', first, second, true],
    ['Đơn sau bắt đầu lúc 10:35', first, atBoundary, false],
    ['Đơn sau bắt đầu lúc 10:35, truyền ngược thứ tự hai khung', atBoundary, first, false],
  ];
  for (const [label, firstInterval, secondInterval, expected] of cases) {
    const actual = intervalsConflict(firstInterval, secondInterval);
    context.diagnostic(`${label} | Trùng lịch thực tế: ${actual} | Mong đợi: ${expected}`);
    assert.equal(actual, expected, label);
  }
});
