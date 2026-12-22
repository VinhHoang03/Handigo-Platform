const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const cases = require('./cases.cjs');
const { score } = require('./score.cjs');
const { buildReport, save, output } = require('./report.cjs');

function options(args) {
  const { values } = parseArgs({ args, options: {
    text: { type: 'boolean' },
    live: { type: 'boolean' }, all: { type: 'boolean' }, report: { type: 'boolean' },
    id: { type: 'string' }, group: { type: 'string' }, repeat: { type: 'string' }, limit: { type: 'string' },
  } });
  const repeat = Number(values.repeat ?? 1);
  const limit = Number(values.limit ?? cases.length);
  if (!Number.isInteger(repeat) || repeat < 1 || repeat > 10 || !Number.isInteger(limit) || limit < 1 || limit > cases.length) {
    throw new Error('Số lần lặp phải từ 1 đến 10, giới hạn từ 1 đến 100.');
  }
  if (values.live && !values.group && !values.id && !values.all && !values.text) {
    throw new Error('Chọn --id, --group, --text hoặc --all khi gọi AI thật.');
  }
  if (values.all && (values.id || values.group || values.text)) throw new Error('Không kết hợp --all với bộ lọc.');
  const selected = cases.filter(c => (!values.text || c.group !== 'voice')
    && (!values.group || values.group === c.group) && (!values.id || values.id === c.id)).slice(0, limit);
  if (!selected.length) throw new Error('Không có tình huống phù hợp.');
  return { live: values.live, report: values.report, repeat, selected };
}

function prepare(live) {
  process.chdir(path.resolve(__dirname, '..'));
  const original = process.env;
  require('../src/scripts/testBackend.cjs').configureTestProcess(original);
  if (live) {
    for (const name of ['AI_AGENT_PROVIDER', 'AI_CHAT_PROVIDER', 'AI_AGENT_MODEL', 'AI_CHAT_MODEL',
      'AI_AGENT_TEMPERATURE', 'AI_AGENT_TIMEOUT_MS', 'AI_AGENT_TOOLS', 'GEMINI_API_KEY', 'OPENAI_API_KEY',
      'ANTHROPIC_API_KEY', 'ADMIN_AI_MODEL', 'ADMIN_AI_API_KEY', 'QUOTATION_AI_API_KEY', 'GEMINI_QUOTATION_MODEL']) {
      if (original[name]) process.env[name] = original[name];
    }
  }
  return require('./handigo.cjs');
}

function voiceFile(id) {
  const file = path.join(output, 'audio', id + '.wav');
  if (!fs.existsSync(file)) return null;
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.size > 3 * 1024 * 1024) throw new Error('Tệp âm thanh không hợp lệ.');
  const buffer = fs.readFileSync(file);
  if (!require('../src/middlewares/quotationAudioUpload.middleware').validQuotationAudio(buffer)) {
    throw new Error('Cần WAV PCM mono 16 kHz, 16 bit, tối đa 90 giây.');
  }
  return buffer;
}

async function run({ live, selected, repeat }, adapter) {
  adapter.validateCases(selected);
  const rows = [];
  const runners = new Map();
  const mode = live ? 'live' : 'check';
  for (let attempt = 1; attempt <= repeat; attempt++) {
    for (const item of selected) {
      const row = { ...item, attempt, status: 'skipped' };
      rows.push(row);
      let audio;
      if (item.group === 'voice') {
        try { audio = voiceFile(item.id); }
        catch (error) { row.status = 'error'; row.note = error.message; continue; }
        if (!audio) { row.note = 'Thiếu audio/' + item.id + '.wav'; continue; }
      }
      if (!live) { row.note = 'Đã kiểm tra dữ liệu, chưa gọi mô hình.'; continue; }
      if (!runners.has(item.group)) {
        try { runners.set(item.group, adapter.createRunner(item.group)); }
        catch { runners.set(item.group, null); }
      }
      const runner = runners.get(item.group);
      if (!runner) { row.note = 'Thiếu hoặc sai cấu hình AI cho nhóm này.'; row.status = 'error'; continue; }
      row.model = runner.model;
      const start = performance.now();
      try {
        const result = await runner.run(item, audio);
        const { pass, review, ...metrics } = score(item, result.actual);
        Object.assign(row, result, metrics, { status: review ? 'review' : pass ? 'pass' : 'fail' });
      } catch (error) {
        const code = Number(error.statusCode ?? error.status);
        row.status = 'error';
        row.note = 'Lỗi gọi mô hình hoặc kiểm tra phản hồi' + (Number.isInteger(code) ? ' (HTTP ' + code + ')' : '');
        if ([401, 403, 429].includes(code)) runners.set(item.group, null);
      }
      row.ms = Math.round(performance.now() - start);
      console.log(item.id, attempt, row.status, row.ms + ' ms');
    }
  }
  return buildReport(mode, rows);
}

function show(report, file) {
  const s = report.summary;
  console.log(report.mode === 'live' ? 'Kết quả đánh giá AI' : 'Kiểm tra dữ liệu, chưa gọi AI');
  console.log('Tổng lượt', s.total, '| Đạt', s.passed, '| Sai', s.failed, '| Lỗi', s.errors,
    '| Cần duyệt', s.review, '| Chưa chạy', s.skipped);
  console.log('Báo cáo', file);
}

async function main() {
  const config = options(process.argv.slice(2));
  if (config.report) {
    const files = ['live', 'check'].map(name => path.join(output, name + '.json')).filter(file => fs.existsSync(file));
    if (!files.length) throw new Error('Chạy npm run test:ai:evaluation trước.');
    for (const file of files) show(JSON.parse(fs.readFileSync(file, 'utf8')), file.replace(/json$/, 'html'));
    return;
  }
  const report = await run(config, prepare(config.live));
  show(report, save(report));
  const { failed, errors, skipped } = report.summary;
  if (failed || errors || (config.live && skipped)) process.exitCode = 1;
}

if (require.main === module) main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
module.exports = { options, run, prepare };
