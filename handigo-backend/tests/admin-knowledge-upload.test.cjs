require('ts-node/register/transpile-only');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { PDFDocument } = require('pdf-lib');
const vision = require('../src/services/ocr.service');
const { extractKnowledgeUpload } = require('../src/ai/knowledge/ingestion/extract-upload');

test('PDF có lớp văn bản được đọc từ tệp và chỉ OCR trang thiếu văn bản', async (t) => {
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText('Chinh sach dat dich vu');
  const ocr = t.mock.method(vision, 'extractPdfPageText', async (_file, pages) => {
    assert.deepEqual(pages, [2]);
    return ['Điều khoản trên trang scan'];
  });
  const read = async () => extractKnowledgeUpload({
    originalname: 'chinh-sach.pdf', buffer: Buffer.from(await pdf.save()),
  });

  assert.deepEqual(await read(), { content: 'Chinh sach dat dich vu', usedOcr: false });
  assert.equal(ocr.mock.callCount(), 0);
  pdf.addPage();
  assert.deepEqual(await read(), {
    content: 'Chinh sach dat dich vu\n\nĐiều khoản trên trang scan', usedOcr: true,
  });
  assert.equal(ocr.mock.callCount(), 1);
});

test('Từ chối tệp giả PDF hoặc Word trước khi lưu bản xem trước', async () => {
  for (const originalname of ['chinh-sach.pdf', 'chinh-sach.docx']) {
    await assert.rejects(extractKnowledgeUpload({ originalname, buffer: Buffer.from('không phải tài liệu') }),
      { statusCode: 400 });
  }
});
