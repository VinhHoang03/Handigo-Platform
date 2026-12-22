const { test } = require('node:test');
const assert = require('node:assert/strict');
require('ts-node/register/transpile-only');

const { isWithinAppointmentHours } = require('../src/utils/bookingPolicy');

const atVietnamTime = (time) => new Date(`2030-01-17T${time}:00+07:00`);

test('CUSTOMER: chấp nhận đúng hai mốc đầu và cuối giờ đặt lịch', (context) => {
  const cases = [
    ['07:59', atVietnamTime('07:59'), false],
    ['08:00', atVietnamTime('08:00'), true],
    ['21:00', atVietnamTime('21:00'), true],
    ['21:01', atVietnamTime('21:01'), false],
    ['Ngày không hợp lệ', new Date(NaN), false],
  ];

  for (const [label, input, expected] of cases) {
    const actual = isWithinAppointmentHours(input);
    context.diagnostic(`${label} | Thực tế: ${actual} | Mong đợi: ${expected}`);
    assert.equal(actual, expected, label);
  }
});
