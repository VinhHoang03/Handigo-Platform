const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const mongoose = require('mongoose');

const load = (file, modules) => {
  const filename = path.join(__dirname, '../src', file);
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, require: name => modules[name] ?? {} }, { filename });
  return exports;
};
const rules = load('utils/complaintResponse.ts', {});
class AppError extends Error { constructor(message, statusCode) { super(message); this.statusCode = statusCode; } }
const userId = '507f1f77bcf86cd799439011';
const complaint = extra => ({ _id: 'r1', reporterId: 'khach', targetUserId: userId, status: 'pending', createdAt: new Date(),
  evidenceImages: [], evidenceFiles: [{ url: 'cua-khach', uploadedBy: 'khach' }, { url: 'cua-admin', uploadedBy: 'admin' }], ...extra });
const service = Report => load('services/complaintResponse.service.ts', {
  mongoose, '../models/report.model': { Report }, '../models/violation.model': { Violation: { countDocuments: async () => 2 } },
  '../utils/appError': { AppError }, '../utils/complaintResponse': rules,
});
const query = value => ({ populate: () => ({ lean: async () => value }), lean: async () => value });

test('Phản hồi hợp lệ được ghi có điều kiện và không lộ bằng chứng nội bộ', async () => {
  let filter;
  const view = await service({ findOneAndUpdate: value => { filter = value;
    return query(complaint({ targetResponse: { note: 'Tôi đã làm đúng' } })); } })
    .respondToComplaint(userId, 'r1', { note: 'Tôi đã làm đúng' });
  assert.equal(String(filter.targetUserId), userId);
  assert.equal(filter.targetResponse, null);
  assert.ok(filter.createdAt.$gt);
  assert.deepEqual(Array.from(view.evidenceUrls), ['cua-khach']);
  assert.equal(view.canRespond, false);
  assert.equal(view.reporterId, undefined);
});

for (const [name, current, status] of [
  ['không phải người bị khiếu nại', null, 404],
  ['đã phản hồi', complaint({ targetResponse: { note: 'x' } }), 409],
  ['đã kết thúc', complaint({ status: 'rejected' }), 409],
  ['quá hạn', complaint({ createdAt: new Date(0) }), 409],
]) {
  test(`Từ chối phản hồi khi ${name}`, async () => {
    await assert.rejects(service({ findOneAndUpdate: () => query(null), findOne: () => query(current) })
      .respondToComplaint(userId, 'r1', { note: 'Giải trình' }), error => error.statusCode === status);
  });
}

test('Ngữ cảnh phạt báo còn chờ phản hồi và số lần tái phạm', async () => {
  const context = await service({ findOne: () => query(complaint({ reportType: 'service_quality' })) }).getPenaltyContext('r1');
  assert.equal(context.awaitingResponse, true);
  assert.equal(context.recentViolationCount, 2);
});
