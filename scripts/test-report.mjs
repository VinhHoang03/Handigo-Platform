import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { groups, root, defaults } from './test-groups.mjs';
import { inventory, tapStats, flutterStats, writeInventory } from './test-stats.mjs';

const { values } = parseArgs({ options: {
  coverage: { type: 'boolean' }, node: { type: 'boolean' },
  integration: { type: 'boolean' }, app: { type: 'boolean' },
} });
const output = join(root, 'outputs', 'testing');
mkdirSync(output, { recursive: true });
const reportDir = join(output, 'coverage');
const c8 = join(root, 'node_modules/c8/bin/c8.js');
if (values.coverage && !existsSync(c8)) throw new Error('Cần chạy npm ci tại thư mục gốc để cài c8.');
const raw = values.coverage ? mkdtempSync(join(output, 'v8-')) : null;
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const save = (file, data) => writeFileSync(file, JSON.stringify(data, null, 2));
function run(command, args, project = '.', env = process.env) {
  const result = spawnSync(command, args, { cwd: join(root, project), encoding: 'utf8', windowsHide: true,
    env, maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) {
    process.exitCode = 1;
    console.error(result.error?.message || result.signal || 'Lệnh kiểm thử thất bại', result.stderr?.slice(-1200) || '');
    const errors = result.stdout?.split('\n').filter(line => /not ok|error:|Error:/.test(line)) ?? [];
    if (errors.length) console.error(errors.slice(-12).join('\n'));
  }
  return result;
}

function record(name, result, counts) {
  const status = result.status === 0 && counts && counts.tests > 0 ? 'ok' : 'error';
  if (status === 'error') process.exitCode = 1;
  save(join(output, name + '.json'), { files: groups[name][1], date: new Date().toISOString(), status, counts });
  console.log(name, counts || 'Không thu được kết quả');
}

// Function tạo thêm phần khai báo hàm và dấu đóng. Bù đúng độ dài trước khi c8 ánh xạ dòng.
function alignFunctionMaps() {
  const files = readdirSync(raw);
  for (const name of files.filter(file => file.startsWith('maps-'))) {
    const pid = name.split('-')[1].split('.')[0];
    const data = read(join(raw, name));
    const scripts = files.filter(f => f.startsWith('coverage-' + pid + '-')).flatMap(f => read(join(raw, f)).result);
    for (const [url, map] of Object.entries(data['source-map-cache'])) {
      const script = scripts.find(s => s.url === url);
      const wrapper = script?.functions[1];
      if (wrapper?.functionName !== '' || wrapper.ranges[0].startOffset !== 1) continue;
      const size = map.lineLengths.reduce((sum, n) => sum + n + 1, -1);
      const prefix = script.functions[0].ranges[0].endOffset - size - 3;
      if (prefix > 0) map.lineLengths.unshift(prefix - 1);
    }
    save(join(raw, name), data);
  }
}

const selected = values.node || values.coverage ? [...defaults] : [];
if (values.integration) selected.push('integration');
try {
  for (const name of selected) {
    console.log('Đang kiểm thử', name);
    const args = ['scripts/run-tests.mjs', name];
    if (raw) args.push('--coverage');
    const result = run(process.execPath, args, '.', raw ? { ...process.env, NODE_V8_COVERAGE: raw } : process.env);
    record(name, result, tapStats(result.stdout || ''));
  }
  if (raw && selected.every(name => read(join(output, name + '.json')).counts?.tests > 0)) {
    alignFunctionMaps();
    const result = run(process.execPath, [c8, 'report', '--temp-directory', raw, '--reports-dir', reportDir,
      '--all', '--merge-async', '--include=handigo-backend/src/**', '--include=handigo-web/src/**',
      '--exclude=**/*.d.ts', '--exclude=**/src/scripts/**', '--extension=.ts', '--extension=.tsx',
      '--extension=.js', '--extension=.cjs', '--extension=.mjs',
      '--reporter=text-summary', '--reporter=json-summary', '--reporter=html', '--reporter=lcovonly']);
    console.log(result.stdout);
    if (result.status === 0) {
      const summary = read(join(reportDir, 'coverage-summary.json'));
      if (!summary.total.lines.covered) throw new Error('Không ghi nhận dòng mã nào. Kiểm tra cấu hình V8.');
      save(join(reportDir, 'run.json'), { date: new Date().toISOString(), groups: selected,
        passed: selected.every(name => read(join(output, name + '.json')).status === 'ok') });
      console.log('Báo cáo độ bao phủ', join(reportDir, 'index.html'));
    }
  } else if (raw) {
    console.error('Không cập nhật độ bao phủ vì có nhóm thiếu kết quả. Kiểm tra lỗi chạy test ở trên.');
  }
} finally {
  if (raw) rmSync(raw, { recursive: true, force: true });
}

if (values.app) {
  const args = ['test', '--no-pub', '--concurrency=2', '--reporter=json'];
  const result = process.platform === 'win32'
    ? run('cmd.exe', ['/d', '/c', 'flutter', ...args], 'handigo-app')
    : run('flutter', args, 'handigo-app');
  record('app', result, flutterStats(result.stdout || ''));
}
const pw = run(process.execPath, ['node_modules/@playwright/test/cli.js', 'test', '--list', '--reporter=list'], 'handigo-web');
const count = pw.stdout?.match(/Total: (\d+) tests? in (\d+) files?/);
const listed = count && Number(count[2]) === groups['real-api'][1].length ? Number(count[1]) : null;
if (listed == null) process.exitCode = 1;
const report = inventory(groups, name => {
  const file = join(output, name + '.json');
  return existsSync(file) ? read(file) : null;
}, listed);
writeInventory(output, report);
