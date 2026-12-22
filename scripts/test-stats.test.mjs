import test from 'node:test';
import assert from 'node:assert/strict';
import { inventory, tapStats, flutterStats, sourceSummary } from './test-stats.mjs';

test('TAP chỉ lấy tổng kết cuối nhóm, không cộng lặp bài con', () => {
  const result = tapStats('    # tests 2\r\n# tests 3\r\n# pass 1\r\n# fail 1\r\n# cancelled 0\r\n# skipped 1\r\n# todo 0\r\n');
  assert.equal(result.tests, 3);
  assert.equal(result.skipped, 1);
  assert.deepEqual(tapStats('not ok 1 - Giao dịch\n# tests 1\n# pass 0\n# fail 1\n# skipped 0\n# cancelled 0\n# todo 0').failures,
    ['Giao dịch']);
  assert.equal(tapStats('# tests 0'), null);
});

test('Flutter loại mục ẩn, phân biệt bài bỏ qua và phát hiện phiên bị ngắt', () => {
  const log = [{ type: 'testDone', hidden: true }, { type: 'testDone', skipped: true },
    { type: 'testDone', result: 'success' }, { type: 'done' }].map(e => JSON.stringify(e)).join('\n');
  const stats = flutterStats(log);
  assert.equal(stats.tests, 2);
  assert.equal(stats.skipped, 1);
  assert.deepEqual(flutterStats('{"type":"testStart","test":{"id":7,"name":"Đơn hàng"}}\n' +
    '{"type":"testDone","testID":7,"result":"failure"}\n{"type":"done"}').failures, ['Đơn hàng']);
  assert.equal(flutterStats(''), null);
});

test('Không tính tệp trùng hoặc dùng lại số liệu khi danh sách đã thay đổi', () => {
  const suite = ['web', ['one.cjs']];
  assert.throws(() => inventory({ web: suite, extra: suite }, () => null), /Trùng/);
  const report = inventory({ web: suite }, () => ({ files: ['two.cjs'], counts: { tests: 10 } }));
  assert.equal(report.rows[0].counts, null);
  assert.equal(report.rows[0].status, 'changed');
  const listed = inventory({ 'real-api': suite }, () => null, 23);
  assert.equal(listed.totals.tests, 0);
  assert.equal(listed.rows[0].listed, 23);
});

test('Tổng số dòng bao gồm tệp chưa chạy và bỏ qua dòng tổng của c8', () => {
  const groups = sourceSummary({
    total: { lines: { total: 10, covered: 1 } },
    'handigo-web/src/a.ts': { lines: { total: 1, covered: 1 } },
    'D:\\project\\handigo-web\\src\\b.ts': { lines: { total: 9, covered: 0 } },
  });
  assert.deepEqual(groups['handigo-web'], { files: 2, lines: 10, covered: 1, untouched: 1,
    gaps: [{ file: 'b.ts', missed: 9 }] });
});
