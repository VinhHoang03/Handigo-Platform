const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(file) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, { exports, require: () => ({}), Intl, Date });
  return exports;
}

const rewards = load('features/provider/utils/providerRewards.ts');
const milestones = [{ diamonds: 75, amount: 20000 }, { diamonds: 150, amount: 30000 }, { diamonds: 225, amount: 50000 }];
const week = (diamonds, extra = {}) => ({
  weekStart: '2026-11-30', status: 'open', programActive: true, milestones,
  summary: { diamonds, amount: 0, eligible: false }, ...extra,
});

test('Tuần thưởng đổi lúc 00:00 thứ Hai theo giờ Việt Nam', () => {
  assert.equal(rewards.rewardWeekOf(new Date('2026-12-06T16:59:59Z')), '2026-11-30');
  assert.equal(rewards.rewardWeekOf(new Date('2026-12-06T17:00:00Z')), '2026-12-07');
  assert.equal(rewards.rewardWeekOfDay('2026-12-06'), '2026-11-30');
  assert.equal(rewards.formatRewardRange('2026-12-28', true), '28/12/2026 – 03/01/2027');
});

test('Tính số kim cương còn thiếu tới mốc kế tiếp', () => {
  assert.equal(rewards.getRewardProgress(milestones, 0).remaining, 75);
  assert.equal(rewards.getRewardProgress(milestones, 75).remaining, 75);
  assert.equal(rewards.getRewardProgress(milestones, 135).remaining, 15);
  assert.equal(rewards.getRewardProgress(milestones, 225).next, undefined);
  assert.equal(rewards.getRewardHeadline(week(135)).title, 'Còn 15 kim cương');
  assert.equal(rewards.getRewardHeadline(week(135)).detail, 'để nhận thêm +30.000 ₫');
  assert.equal(rewards.getRewardHeadline(week(230)).title, 'Đã đạt mốc cao nhất');
});

test('Không hứa nhận tiền khi chương trình chưa áp dụng hoặc không có dữ liệu', () => {
  const inactive = week(135, { programActive: false });
  assert.equal(rewards.getRewardHeadline(inactive).detail, 'để đạt mốc thưởng 30.000 ₫');
  assert.match(rewards.getRewardNotice(inactive), /chưa áp dụng/);
  const empty = week(0, { status: 'inactive', summary: null });
  assert.equal(rewards.getRewardHeadline(empty).title, 'Chưa có dữ liệu thưởng');
});

test('Thông báo theo trạng thái tuần', () => {
  assert.equal(rewards.getRewardNotice(week(80)), '');
  assert.match(rewards.getRewardNotice(week(80, { status: 'pending' })), /chờ chốt/);
  assert.match(rewards.getRewardNotice(week(80, { status: 'settled', summary: { diamonds: 80, amount: 20000, eligible: true } })), /20\.000 ₫/);
  assert.match(rewards.getRewardNotice(week(80, { status: 'settled' })), /chưa đủ điều kiện/);
});

test('Giao dịch thưởng tuần có nhãn trong ví', () => {
  assert.equal(load('features/wallet/components/wallet-formatters.ts').transactionLabels.provider_weekly_reward, 'Tiền thưởng tuần');
});
