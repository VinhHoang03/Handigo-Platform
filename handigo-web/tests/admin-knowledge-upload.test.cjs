const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const axios = require('axios');

test('Bản xem trước kho kiến thức gửi DOCX và thông tin tài liệu dưới dạng multipart', async () => {
  const filename = 'Chính sách đặt dịch vụ.docx';
  const mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const fileBytes = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
  const documentId = 'a'.repeat(64);
  const preview = { previewId: 'ban-xem-truoc' };
  const client = axios.create({
    headers: { 'Content-Type': 'application/json' },
    adapter: async config => {
      assert.equal(config.url, '/system-configs/ai-knowledge/preview');
      assert.match(config.headers.getContentType(), /^multipart\/form-data/);
      assert.ok(config.data instanceof FormData);
      assert.equal(config.data.get('title'), 'Chính sách đặt dịch vụ');
      assert.equal(config.data.get('topic'), 'booking');
      assert.equal(config.data.get('documentId'), documentId);
      const file = config.data.get('file');
      assert.equal(file.name, filename);
      assert.equal(file.type, mime);
      assert.deepEqual(Buffer.from(await file.arrayBuffer()), fileBytes);
      return { data: { success: true, data: preview }, status: 200, statusText: 'OK', headers: {}, config };
    },
  });
  const exports = {};
  const source = fs.readFileSync(path.join(__dirname, '../src/features/admin/api/adminKnowledge.api.ts'), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, {
    exports, FormData,
    require: name => {
      if (name === '@/api/client') return { default: client, __esModule: true };
      if (name === '@/api/response') return { unwrap: response => response.data.data };
      throw new Error(`Module ngoài phạm vi kiểm thử: ${name}`);
    },
  });
  const result = await exports.adminKnowledgeApi.preview(
    new File([fileBytes], filename, { type: mime }),
    'Chính sách đặt dịch vụ',
    'booking',
    documentId,
  );
  assert.deepEqual(result, preview);
});
