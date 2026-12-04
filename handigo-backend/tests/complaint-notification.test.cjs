const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const filename = path.join(__dirname, '../src/services/complaintNotification.service.ts');
const load = send => {
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  const modules = { '../utils/complaintResponse': { COMPLAINT_RESPONSE_HOURS: 48 },
    '../utils/logger': { createLogger: () => ({ warn() {} }) }, './notification.service': { createNotificationRecord: send } };
  vm.runInNewContext(code, { exports, require: name => modules[name] ?? {} }, { filename });
  return exports;
};
const report = { _id: 'r1', reportType: 'service_quality', title: 'Sửa chưa đạt', reporterId: 'khach', targetUserId: 'tho' };

test('Mỗi quyết định và hình phạt khiếu nại đều báo cho khách và thợ', async () => {
  const sent = [];
  const service = load(async input => { sent.push(input); });
  for (const status of ['under_review', 'evidence_requested', 'confirmed', 'rejected', 'resolved']) {
    sent.length = 0;
    await service.notifyComplaintStatus(report, status);
    assert.deepEqual(sent.map(item => item.userId).sort(), ['khach', 'tho']);
  }
  sent.length = 0;
  await service.notifyComplaintPenalty(report, 'RESTRICT_ORDER_RECEIVING', 3);
  assert.deepEqual(sent.map(item => item.userId).sort(), ['khach', 'tho']);
  assert.ok(sent.every(item => item.content.includes('Hạn chế nhận đơn 3 ngày')));
});

test('Báo cáo khác không dùng thông báo khiếu nại; lỗi gửi không làm hỏng quyết định', async () => {
  let calls = 0;
  const service = load(async () => { calls++; throw new Error('mất kết nối'); });
  await service.notifyComplaintStatus({ ...report, reportType: 'spam_chat' }, 'confirmed');
  assert.equal(calls, 0);
  await service.notifyComplaintStatus(report, 'confirmed');
  assert.equal(calls, 2);
});
