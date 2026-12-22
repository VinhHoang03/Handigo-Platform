const fs = require('node:fs');
const path = require('node:path');
const { summarize } = require('./score.cjs');
const output = path.resolve(__dirname, '../../outputs/ai');
const labels = { pass: 'Đạt', fail: 'Sai', error: 'Lỗi', skipped: 'Chưa chạy', review: 'Cần duyệt' };
const percent = n => n == null ? '—' : (100 * n).toFixed(1) + '%';
function escape(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return (text ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function buildReport(mode, rows) {
  const groups = {};
  for (const group of new Set(rows.map(row => row.group))) {
    groups[group] = summarize(rows.filter(row => row.group === group));
  }
  return { mode, createdAt: new Date().toISOString(), summary: summarize(rows), groups, rows };
}

function render({ mode, createdAt, summary, groups, rows }) {
  const title = mode === 'live' ? 'Đánh giá AI trên dữ liệu mẫu' : 'Kiểm tra bộ dữ liệu • chưa gọi AI';
  const stats = Object.entries({ ...groups, 'Tổng': summary }).map(([group, s]) =>
    '<tr>' + [group, s.total, s.passed, s.failed, s.errors, s.review, s.skipped, percent(s.accuracy),
      percent(s.wer), s.p95 ?? '—', s.tokenRows ? s.inputTokens + ' / ' + s.outputTokens : '—']
      .map(value => '<td>' + escape(value) + '</td>').join('') + '</tr>').join('');
  const details = rows.map(row => '<tr class="' + row.status + '"><td>' + escape(row.id) + ' · ' + row.attempt +
    '<br>' + escape(row.model) + '</td><td>' + escape(row.input) + '</td><td>' + escape(row.expected) +
    '</td><td>' + escape(row.actual ?? row.note) + '</td><td>' + labels[row.status] +
    '<br>' + (row.ms == null ? '' : row.ms + ' ms') + '</td></tr>').join('');
  return '<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width">' +
    '<title>Handigo · Kiểm thử AI</title><style>body{font:15px/1.5 system-ui;margin:4%;color:#172d45}' +
    'table{width:100%;border-collapse:collapse}th,td{border-bottom:1px solid #d6e1ed;padding:10px;text-align:left;vertical-align:top;overflow-wrap:anywhere}' +
    'th{background:#17345b;color:white}tr.error,tr.fail{background:#fee6e4}tr.review{background:#fff6db}' +
    'tr.pass td:last-child{color:#046c52}section{overflow:auto}h2{margin-top:2em}</style>' +
    '<h1>Handigo · ' + title + '</h1><p>' + escape(createdAt) + '</p>' +
    '<p>Tỷ lệ đạt = đạt / (đạt + sai). Xem riêng lỗi, lượt cần duyệt và lượt chưa chạy. ' +
    'WER = tổng lỗi từ / tổng từ tham chiếu. Token chỉ tính khi có số liệu. P95 tính theo lượt đã gọi.</p>' +
    '<section><table><tr><th>Nhóm</th><th>Lượt</th><th>Đạt</th><th>Sai</th><th>Lỗi</th><th>Cần duyệt</th>' +
    '<th>Chưa chạy</th><th>Tỷ lệ đạt</th><th>WER</th><th>P95 (ms)</th><th>Token vào / ra</th></tr>' + stats +
    '</table></section><h2>Đối chiếu từng lượt</h2><section><table><tr><th>Mã · lần chạy</th><th>Đầu vào</th>' +
    '<th>Mong đợi</th><th>Kết quả hoặc ghi chú</th><th>Trạng thái</th></tr>' + details + '</table></section></html>';
}

function save(report) {
  fs.mkdirSync(output, { recursive: true });
  const base = path.join(output, report.mode);
  fs.writeFileSync(base + '.json', JSON.stringify(report, null, 2));
  fs.writeFileSync(base + '.html', render(report));
  return base + '.html';
}
module.exports = { buildReport, render, save, output };
