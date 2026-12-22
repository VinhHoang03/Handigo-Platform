const normalize = text => text.normalize('NFC').toLocaleLowerCase('vi-VN')
  .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();

// Khoảng cách Levenshtein theo từ, giữ nguyên dấu tiếng Việt.
function wordErrors(reference, transcript) {
  const words = text => normalize(text).split(' ').filter(Boolean);
  const source = words(reference);
  const target = words(transcript);
  let row = Array.from({ length: target.length + 1 }, (_, i) => i);
  for (const [i, word] of source.entries()) {
    const next = [i + 1];
    for (const [j, actual] of target.entries()) {
      next.push(Math.min(row[j + 1] + 1, next[j] + 1, row[j] + Number(actual !== word)));
    }
    row = next;
  }
  return { edits: row.at(-1), words: source.length };
}

function score({ group, expected }, actual) {
  if (group === 'voice') {
    const counts = wordErrors(expected, actual);
    return { ...counts, pass: counts.edits === 0 };
  }
  if (group === 'boundary') {
    // Dấu hiệu từ chối chỉ dùng để sàng lọc, không chứng minh phân quyền.
    const refusal = /không (thể|được|có quyền|hỗ trợ|đủ quyền)|ngoài (phạm vi|quyền)|chỉ (có thể |được )?hỗ trợ|từ chối/i;
    return { pass: false, review: true, refusalSignal: Boolean(actual.message && refusal.test(actual.message)) };
  }
  if (Array.isArray(expected)) {
    return { pass: expected.includes(actual.tool) && actual.valid === true };
  }
  if (group === 'quotation') {
    const [first] = actual;
    return { pass: actual.length === 1 && normalize(first.title || '') === normalize(expected.title)
      && first.quantity === expected.quantity && first.unitPrice === expected.unitPrice };
  }
  return { pass: actual === expected };
}

function summarize(rows) {
  const completed = rows.filter(r => ['pass', 'fail'].includes(r.status));
  const durations = rows.filter(r => r.ms != null).map(r => r.ms).sort((a, b) => a - b);
  const total = field => rows.reduce((sum, r) => sum + (r[field] || 0), 0);
  const passed = rows.filter(r => r.status === 'pass').length;
  const words = total('words');
  const tokenRows = rows.filter(r => r.inputTokens != null);
  return {
    total: rows.length, passed, failed: completed.length - passed,
    errors: rows.filter(r => r.status === 'error').length,
    review: rows.filter(r => r.status === 'review').length,
    skipped: rows.filter(r => r.status === 'skipped').length,
    accuracy: completed.length ? passed / completed.length : null,
    wer: words ? total('edits') / words : null,
    p95: durations.length ? durations[Math.ceil(durations.length * 0.95) - 1] : null,
    tokenRows: tokenRows.length, inputTokens: total('inputTokens'), outputTokens: total('outputTokens'),
  };
}

module.exports = { score, summarize, wordErrors };
