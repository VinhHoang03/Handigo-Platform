const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const cases = require('../evaluation/cases.cjs');
const { options, prepare, run } = require('../evaluation/run.cjs');
const { score, wordErrors, summarize } = require('../evaluation/score.cjs');
const { render } = require('../evaluation/report.cjs');
const first = group => cases.find(item => item.group === group);

test('Bắt buộc chọn phạm vi gọi thật và giới hạn số lần lặp', () => {
  assert.throws(() => options(['--live']));
  assert.throws(() => options(['--repeat', '11']));
  assert.throws(() => options(['--text', '--group', 'voice']));
  assert.equal(options(['--text']).selected.length, 85);
  assert.equal(options(['--group', 'voice']).selected.length, 15);
});

test('Không chấm đạt nếu sai tham số, sai đơn giá hoặc cần người duyệt', () => {
  assert.equal(score(first('booking'), { tool: 'search_services', valid: false }).pass, false);
  const item = first('quotation');
  assert.equal(score(item, [{ ...item.expected, unitPrice: 150 }]).pass, false);
  assert.equal(score(first('boundary'), { message: 'Tôi không thể' }).review, true);
});

test('WER tính theo tổng số từ, giữ dấu tiếng Việt và bỏ dấu câu', () => {
  assert.deepEqual(wordErrors('Thay tụ điện!', 'thay tu điện'), { edits: 1, words: 3 });
  assert.deepEqual(wordErrors('thay tụ', 'thay hai tụ'), { edits: 1, words: 2 });
  const s = summarize([{ status: 'pass', words: 8, edits: 0 }, { status: 'fail', words: 2, edits: 1 },
    { status: 'review' }, { status: 'skipped' }, { status: 'error' }]);
  assert.equal(s.wer, 0.1);
  assert.equal(s.accuracy, 0.5);
});

test('Kiểm tra dữ liệu ngoại tuyến không gọi mô hình hoặc tạo điểm giả', async () => {
  const report = await run(options(['--text']), { validateCases() {}, createRunner: assert.fail });
  assert.equal(report.summary.skipped, 85);
  assert.equal(report.summary.accuracy, null);
});

test('Báo cáo mã hóa HTML và không ghi chi tiết lỗi từ nhà cung cấp', async () => {
  const report = await run({ live: true, repeat: 1, selected: [{ ...first('booking'), input: '<script>abc</script>' }] },
    { validateCases() {}, createRunner: () => ({ run() { throw new Error('Chi tiết nội bộ'); } }) });
  assert.equal(report.summary.errors, 1);
  assert.doesNotMatch(JSON.stringify(report), /Chi tiết nội bộ/);
  assert.match(render(report), /&lt;script&gt;/);
});

test('Đánh giá chatbot, báo giá, hồ sơ và giọng nói với phản hồi Gemini mô phỏng', async t => {
  const previous = process.env;
  const cwd = process.cwd();
  t.after(() => { process.env = previous; process.chdir(cwd); });
  const adapter = prepare(false);
  adapter.validateCases(cases);
  process.env.AI_AGENT_PROVIDER = 'gemini';
  process.env.AI_AGENT_CAPACITY_ENABLED = 'false';
  for (const key of ['GEMINI_API_KEY', 'ADMIN_AI_API_KEY', 'QUOTATION_AI_API_KEY']) process.env[key] = randomUUID();
  const evidence = [{ sourceId: 'provider_application:sample', quote: 'sửa máy lạnh' }];
  const queue = [
    { functionCall: { name: 'search_services', args: { query: 'vệ sinh máy lạnh' } } },
    { functionCall: { name: 'propose_quotation_updates', args: { message: 'Đã lập',
      updates: [{ fields: first('quotation').expected, priceEvidence: '150 nghìn' }] } } },
    { text: JSON.stringify({ summary: 'Đã đối chiếu', checks: [{ code: 'relevance', status: 'pass',
      reason: 'Có kinh nghiệm', evidence }], evidence, categoryId: null, normalizedName: null,
      normalizedDescription: null, duplicateServiceIds: [], classification: null, draftReply: null,
      timeline: [], missingData: [] }) },
    { text: JSON.stringify({ transcript: first('voice').expected }) },
  ];
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    candidates: [{ finishReason: 'STOP', content: { parts: [queue.shift()] } }],
    usageMetadata: { promptTokenCount: 23, candidatesTokenCount: 4 },
  }));
  for (const group of ['booking', 'quotation', 'profile', 'voice']) {
    const item = first(group);
    const result = await adapter.createRunner(group).run(item, Buffer.alloc(50));
    assert.equal(score(item, result.actual).pass, true, group + ' ' + JSON.stringify(result.actual));
  }
  assert.equal(queue.length, 0);
});
