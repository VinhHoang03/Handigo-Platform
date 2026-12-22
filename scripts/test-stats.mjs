import { join } from 'node:path';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { targets } from './test-groups.mjs';

export function tapStats(text) {
  const pairs = [...text.matchAll(/^# (tests|pass|fail|skipped|cancelled|todo) (\d+)\r?$/gm)];
  const counts = Object.fromEntries(pairs.map(([, key, n]) => [key, Number(n)]));
  if (pairs.length !== 6 || counts.tests !== counts.pass + counts.fail + counts.skipped + counts.cancelled + counts.todo) return null;
  const failures = [...text.matchAll(/^\s*not ok \d+ - (.+)$/gm)].map(([, name]) => name);
  return { ...counts, failures };
}

export function flutterStats(text) {
  const counts = { tests: 0, pass: 0, fail: 0, skipped: 0, cancelled: 0, todo: 0 };
  const names = new Map();
  const failures = [];
  let done = false;
  for (const line of text.split('\n')) {
    if (!line.startsWith('{')) continue;
    const event = JSON.parse(line);
    if (event.type === 'testStart') names.set(event.test.id, event.test.name);
    if (event.type === 'done') done = true;
    if (event.type !== 'testDone' || event.hidden) continue;
    counts.tests++;
    const status = event.skipped ? 'skipped' : event.result === 'success' ? 'pass' : 'fail';
    counts[status]++;
    if (status === 'fail') failures.push(names.get(event.testID) || 'Bài ' + event.testID);
  }
  return done ? { ...counts, failures } : null;
}

export function inventory(groups, snapshot, listed) {
  const files = new Set();
  const standalone = new Set(['browser', 'smoke', 'time-wheel', 'admin-browser']);
  const rows = Object.entries(groups).map(([name, [project, list]]) => {
    const paths = list.map(file => join(project, file).replaceAll('\\', '/'));
    for (const path of paths) {
      if (files.has(path)) throw new Error('Trùng tệp kiểm thử ' + path);
      files.add(path);
    }
    const saved = snapshot(name);
    const valid = saved && JSON.stringify(saved.files) === JSON.stringify(list);
    return { name, files: paths, date: valid ? saved.date : null,
      status: valid ? saved.status : saved ? 'changed' : 'unknown',
      counts: valid ? saved.counts : null, listed: name === 'real-api' ? listed : null,
      standalone: standalone.has(name) };
  });
  const totalFiles = names => rows.filter(r => names.includes(r.name)).reduce((n, r) => n + r.files.length, 0);
  const measured = rows.filter(r => r.counts);
  const totals = Object.fromEntries(['tests', 'pass', 'fail', 'skipped', 'cancelled', 'todo'].map(key =>
    [key, measured.reduce((n, r) => n + r.counts[key], 0)]));
  return { created: new Date().toISOString(), files: files.size, nodeFiles: totalFiles(targets.node),
    measuredGroups: measured.map(r => r.name), standaloneFiles: totalFiles([...standalone]), totals,
    allFiles: totalFiles(targets.all), rows };
}

export function sourceSummary(summary) {
  const modules = {};
  for (const [path, stats] of Object.entries(summary)) {
    const match = path.replaceAll('\\', '/').match(/(?:^|\/)(handigo-(?:backend|web))\/src\/(.+)$/);
    if (!match) continue;
    const area = match[1];
    const entry = modules[area] ??= { files: 0, untouched: 0, lines: 0, covered: 0, gaps: [] };
    entry.files++;
    if (stats.lines.covered === 0) entry.untouched++;
    entry.lines += stats.lines.total;
    entry.covered += stats.lines.covered;
    const missed = stats.lines.total - stats.lines.covered;
    if (missed) entry.gaps.push({ file: match[2], missed });
  }
  for (const entry of Object.values(modules)) {
    entry.gaps.sort((a, b) => b.missed - a.missed);
  }
  return modules;
}

export function writeInventory(output, report) {
  const labels = { ok: 'Đã chạy', error: 'Lỗi', unknown: 'Chưa đo', changed: 'Đã đổi danh sách' };
  const rows = report.rows.map(r => ({
    'Nhóm': r.name, 'Tệp': r.files.length, 'Bài': r.counts?.tests ?? r.listed ?? '—',
    'Đạt': r.counts?.pass ?? '—', 'Lỗi': r.counts?.fail ?? '—', 'Bỏ qua': r.counts?.skipped ?? '—',
    'Hủy': r.counts?.cancelled ?? '—', 'Chờ': r.counts?.todo ?? '—',
    'Trạng thái': r.listed != null ? 'Chỉ liệt kê' : r.standalone ? 'Chạy riêng theo tệp' : labels[r.status],
    'Lần chạy (UTC)': r.date ?? '—',
  }));
  const summary = report.files + ' tệp duy nhất · npm test gồm ' + report.nodeFiles +
    ' tệp · test:all gồm ' + report.allFiles + ' tệp · ' + report.standaloneFiles + ' tệp đếm theo script';
  console.table(rows);
  console.log(summary);
  const measured = report.measuredGroups.length ? 'Tổng ' + report.totals.tests + ' bài đã ghi nhận trong các nhóm ' +
    report.measuredGroups.join(', ') + '. Đạt ' + report.totals.pass + ', lỗi ' + report.totals.fail +
    ', bỏ qua ' + report.totals.skipped + ', hủy ' + report.totals.cancelled + ', chờ ' + report.totals.todo + '.' :
    'Chưa có kết quả thực thi. Dùng npm run test:inventory -- --node để chạy nhóm Node.js.';
  console.log(measured);
  const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const tr = cells => '<tr>' + cells.map(v => '<td>' + escape(v) + '</td>').join('') + '</tr>';
  const summaryPath = join(output, 'coverage/coverage-summary.json');
  let coverage = '';
  if (existsSync(summaryPath)) {
    report.coverage = sourceSummary(JSON.parse(readFileSync(summaryPath, 'utf8')));
    coverage = '<h2>Độ bao phủ Node.js gần nhất</h2><a href="coverage/index.html">Xem chi tiết từng dòng</a>';
    const runPath = join(output, 'coverage/run.json');
    report.coverageRun = existsSync(runPath) ? JSON.parse(readFileSync(runPath, 'utf8')) :
      { date: statSync(summaryPath).mtime.toISOString() };
    const { date, groups, passed } = report.coverageRun;
    coverage += '<p>' + escape(date) + ' ' + escape(groups?.join(', ') || '') +
      (passed === false ? ' · Có nhóm kiểm thử thất bại' : '') + '</p>';
    for (const [area, data] of Object.entries(report.coverage)) {
      const pct = data.lines ? (100 * data.covered / data.lines).toFixed(2) + '%' : '—';
      const text = area + ' · ' + pct + ' dòng (' + data.covered + '/' + data.lines +
        ') · ' + data.untouched + '/' + data.files + ' tệp chưa ghi nhận dòng nào được chạy';
      console.log(text);
      coverage += '<h3>' + escape(text) + '</h3><table>' + tr(['Tệp có nhiều dòng chưa chạy nhất', 'Số dòng']) +
        data.gaps.slice(0, 10).map(gap => tr([gap.file, gap.missed])).join('') + '</table>';
    }
  }
  const html = '<!doctype html><html lang="vi"><meta charset="utf-8"><title>Kiểm kê kiểm thử Handigo</title>' +
    '<style>body{font:16px/1.6 system-ui;color:#16344a;margin:4%}table{border-collapse:collapse}' +
    'td{padding:6px 12px;border-bottom:1px solid #ddd}tr:first-child{background:#164566;color:white}</style>' +
    '<h1>Kiểm kê kiểm thử Handigo</h1><p>' + summary + '</p><p>' + escape(measured) + '</p>' +
    '<table>' + tr(Object.keys(rows[0])) +
    rows.map(row => tr(Object.values(row))).join('') + '</table>' +
    '<p>Kết quả gần nhất theo nhóm. Dấu — nghĩa là chưa có số liệu. Node có thể tính một script độc lập là một bài. ' +
    'Các nhóm unit nhanh và AI đã nằm trong các nhóm chính. Playwright chỉ liệt kê kịch bản.</p>' +
    report.rows.map(r => r.counts?.failures?.length ? '<h3>Bài lỗi · ' + escape(r.name) + '</h3><pre>' +
      escape(r.counts.failures.join('\n')) + '</pre>' : '').join('') +
    report.rows.map(r => '<details><summary>' + escape(r.name) + '</summary><pre>' +
      escape(r.files.join('\n')) + '</pre></details>').join('') + coverage + '</html>';
  writeFileSync(join(output, 'inventory.json'), JSON.stringify(report, null, 2));
  writeFileSync(join(output, 'index.html'), html);
  console.log('Báo cáo kiểm kê', join(output, 'index.html'));
}
