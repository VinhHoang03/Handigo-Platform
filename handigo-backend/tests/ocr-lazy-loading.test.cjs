const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const file = path.join(__dirname, '../src/services/ocr.service.ts');
const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: {
    target: ts.ScriptTarget.ES2020,
    module: ts.ModuleKind.CommonJS,
    esModuleInterop: true,
  },
}).outputText;

// Dùng dịch vụ giả lập để kiểm tra thời điểm nạp, không truy cập mạng hoặc credential.
function setup({ failImport = false, failConstructor = false, pages = 2, invalidPdf = false, text = 'Nội dung OCR' } = {}) {
  const loaded = [];
  const calls = [];
  let constructors = 0;
  const annotation = { fullTextAnnotation: { text, pages: [{ blocks: [{ confidence: 0.9 }] }] } };
  class ImageAnnotatorClient {
    constructor() {
      constructors++;
      if (failConstructor) {
        failConstructor = false;
        throw new Error('Khởi tạo thất bại');
      }
    }
    async textDetection(request) { calls.push(request); return [annotation]; }
    async batchAnnotateFiles(request) {
      calls.push(request);
      return [{ responses: [{ responses: [annotation] }] }];
    }
  }
  const exports = {};
  vm.runInNewContext(code, {
    exports,
    process: { env: {} },
    require(name) {
      loaded.push(name);
      if (name === '@google-cloud/vision') {
        if (failImport) {
          failImport = false;
          throw new Error('Nạp thư viện thất bại');
        }
        return { ImageAnnotatorClient };
      }
      if (name === 'pdf-lib') return { PDFDocument: { async load(buffer, options) {
        calls.push({ buffer, options });
        if (invalidPdf) throw new Error('PDF lỗi');
        return { getPageCount: () => pages };
      } } };
      if (name === 'node:fs' || name === 'node:path') return require(name);
      throw new Error(`Module ngoài dự kiến: ${name}`);
    },
  }, { filename: file });
  return { ...exports, loaded, calls, constructors: () => constructors };
}

test('OCR mặt trước CCCD bỏ nhãn quốc tịch đọc sai và giữ đủ địa chỉ nhiều dòng', async () => {
  const context = setup({ text: [
    'Số: 012345678901',
    'Họ và tên / Full name: Nguyễn Văn Mẫu',
    'Giới tính / Sex: Nam Quốc tịch: Natitonal Việt Nam',
    'Nơi thường trú / Place of residence: 10 Đường Mẫu',
    'Phường Mẫu, Hà Nội',
  ].join('\n') });
  const result = await context.extractDocumentSuggestion(Buffer.from('ảnh giả lập'), 'image/jpeg', 'cccd_front');
  assert.equal(result.documentNumber, '012345678901');
  assert.equal(result.nationality, 'Việt Nam');
  assert.equal(result.gender, 'male');
  assert.equal(result.placeOfResidence, '10 Đường Mẫu, Phường Mẫu, Hà Nội');
  assert.equal(result.issuedPlace, undefined);
});

test('OCR mặt trước từ chối mã IDVNM khi tải nhầm ảnh mặt sau', async () => {
  for (const marker of ['IDVNM', 'ID VNM', 'I D V N M']) {
    const context = setup({ text: [
      'Nơi cư trú: Hà Nội',
      'Ngày hết hạn: 01/01/2030',
      `${marker}0123456789012345<<`,
      '123456789012',
    ].join('\n') });
    const result = await context.extractDocumentSuggestion(Buffer.from('ảnh giả lập'), 'image/jpeg', 'cccd_front');
    assert.equal(result.documentNumber, undefined);
    assert.equal(result.placeOfResidence, undefined);
    assert.equal(result.expiresAt, undefined);
    assert.match(result.warnings[0], /tải đúng ảnh mặt trước CCCD/);
  }
});

test('OCR CCCD chỉ điền dãy đúng 12 chữ số từ trường số định danh', async () => {
  for (const [text, expected] of [
    ['Số định danh cá nhân / Personal identification number\n0123 4567 8901', '012345678901'],
    ['Số CCCD: 01234567890123', undefined],
    ['Nơi cư trú: Hà Nội\n123456789012', undefined],
  ]) {
    const context = setup({ text });
    const result = await context.extractDocumentSuggestion(Buffer.from('ảnh giả lập'), 'image/jpeg', 'cccd_front');
    assert.equal(result.documentNumber, expected);
  }
});

test('OCR mặt sau từ chối ảnh mặt trước dù nhận diện được hạn và địa chỉ', async () => {
  for (const frontFields of [
    ['Số định danh cá nhân: 012345678901'],
    ['Họ và tên / Full name: Nguyễn Văn Mẫu', 'Quốc tịch / Nationality: Việt Nam'],
    ['CĂN CƯỚC CÔNG DÂN'],
  ]) {
    const context = setup({ text: [
      ...frontFields,
      'Quê quán / Place of origin: Huế',
      'Có giá trị đến / Date of expiry: 01/01/2030',
    ].join('\n') });
    const result = await context.extractDocumentSuggestion(Buffer.from('ảnh giả lập'), 'image/jpeg', 'cccd_back');
    assert.equal(result.placeOfOrigin, undefined);
    assert.equal(result.expiresAt, undefined);
    assert.match(result.warnings[0], /tải đúng ảnh mặt sau CCCD/);
  }
});

test('OCR mặt sau căn cước lấy cơ quan cấp và địa chỉ từ đúng trường', async () => {
  const context = setup({ text: [
    'Nơi đăng ký khai sinh / Place of birth: Đà Nẵng',
    'Nơi cư trú / Place of residence: Hà Nội',
    'Nơi cấp / Place of issue',
    'Ngày, tháng, năm cấp / Date of issue: 02/04/2025',
    'BỘ CÔNG AN / MINISTRY OF PUBLIC SECURITY',
  ].join('\n') });
  const result = await context.extractDocumentSuggestion(Buffer.from('ảnh giả lập'), 'image/jpeg', 'cccd_back');
  assert.equal(result.issuedPlace, 'BỘ CÔNG AN');
  assert.equal(result.issuedAt, '2025-04-02');
  assert.equal(result.placeOfOrigin, 'Đà Nẵng');
  assert.equal(result.placeOfResidence, 'Hà Nội');
  assert.equal(result.documentNumber, undefined);
});

test('OCR CCCD bỏ nhãn quê quán sai chính tả và ký tự rời trước quốc tịch', async () => {
  const context = setup({ text: [
    'Giới tính / Sex: Nam Quốc tịch / Nationlity',
    'I',
    'Việt Nam',
    'Quê quán',
    'Place of orgin',
    'Đà Nẵng',
  ].join('\n') });
  const result = await context.extractDocumentSuggestion(Buffer.from('ảnh giả lập'), 'image/jpeg', 'cccd_front');
  assert.equal(result.gender, 'male');
  assert.equal(result.nationality, 'Việt Nam');
  assert.equal(result.placeOfOrigin, 'Đà Nẵng');
});

test('OCR CCCD để trống quốc tịch và quê quán nếu ảnh chỉ có nhãn hoặc ký tự rời', async () => {
  const context = setup({ text: 'Quốc tịch / Nationality: I\nQuê quán / Place of orgin\nNơi cư trú: Huế' });
  const result = await context.extractDocumentSuggestion(Buffer.from('ảnh giả lập'), 'image/jpeg', 'cccd_front');
  assert.equal(result.nationality, undefined);
  assert.equal(result.placeOfOrigin, undefined);
  assert.equal(result.placeOfResidence, 'Huế');
});

test('OCR bỏ dấu phân cách đọc thành I trước nhãn họ tên và quốc tịch', async () => {
  for (const lineBreak of [' ', '\n']) {
    const context = setup({ text: [
      `Họ và tên${lineBreak}I Full name`,
      'Nguyễn Văn Mẫu',
      `Quốc tịch${lineBreak}I Nationality`,
      'Việt Nam',
    ].join('\n') });
    const result = await context.extractDocumentSuggestion(Buffer.from('ảnh giả lập'), 'image/jpeg', 'cccd_front');
    assert.equal(result.fullName, 'Nguyễn Văn Mẫu');
    assert.equal(result.nationality, 'Việt Nam');
  }
});

test('OCR không dùng nhãn kế tiếp hoặc dấu phân cách làm họ tên', async () => {
  const context = setup({ text: 'Họ và tên: I\nI Full name\nI Nationality: Việt Nam' });
  const result = await context.extractDocumentSuggestion(Buffer.from('ảnh giả lập'), 'image/jpeg', 'cccd_front');
  assert.equal(result.fullName, undefined);
  assert.equal(result.nationality, 'Việt Nam');
});

test('OCR hộ chiếu đọc số, họ tên tách dòng và nơi sinh, không lấy ngày sinh làm ngày cấp', async () => {
  const context = setup({ text: [
    'Số hộ chiếu / Passport No. C1234567',
    'Họ / Surname',
    'Nguyễn',
    'Chữ đệm và tên / Given names: Văn Mẫu',
    'Quốc tịch / Natitonal: Việt Nam',
    'Ngày sinh / Date of birth: 01/01/1990',
    'Nơi sinh / Place of birth: Huế',
    'Nơi cấp / Authority: Cục Quản lý xuất nhập cảnh',
    'Ngày hết hạn / Date of expiry: 01/01/2030',
    'Nơi cư trú / Address: Hà Nội',
  ].join('\n') });
  const result = await context.extractDocumentSuggestion(Buffer.from('ảnh giả lập'), 'image/jpeg', 'passport');
  assert.equal(result.documentNumber, 'C1234567');
  assert.equal(result.fullName, 'Nguyễn Văn Mẫu');
  assert.equal(result.nationality, 'Việt Nam');
  assert.equal(result.issuedPlace, 'Cục Quản lý xuất nhập cảnh');
  assert.equal(result.issuedAt, undefined);
  assert.equal(result.expiresAt, '2030-01-01');
  assert.equal(result.placeOfOrigin, 'Huế');
  assert.equal(result.placeOfResidence, undefined);
});

test('Nạp service không nạp Vision hoặc PDF; OCR ảnh chỉ nạp Vision và dùng chung client', async () => {
  const context = setup();
  assert.equal(context.loaded.includes('@google-cloud/vision'), false);
  assert.equal(context.loaded.includes('pdf-lib'), false);
  const buffer = Buffer.from('ảnh giả lập');
  const results = await Promise.all([
    context.extractText(buffer, 'image/png'),
    context.extractText(buffer, 'image/jpeg'),
  ]);
  await context.extractText(buffer, 'image/webp');
  assert.equal(context.constructors(), 1);
  assert.equal(context.loaded.filter(name => name === '@google-cloud/vision').length, 1);
  assert.equal(context.loaded.includes('pdf-lib'), false);
  assert.equal(results[0].text, 'Nội dung OCR');
  assert.equal(results[0].confidence, 0.9);
  assert.equal(context.calls[0].image.content, buffer);
});

test('OCR PDF nạp thư viện đúng lúc và gửi đúng danh sách trang', async () => {
  const context = setup();
  const buffer = Buffer.from('PDF giả lập');
  const result = await context.extractText(buffer, 'application/pdf');
  assert.equal(context.loaded.includes('pdf-lib'), true);
  assert.equal(context.calls[0].buffer, buffer);
  assert.equal(context.calls[0].options.updateMetadata, false);
  assert.deepEqual(Array.from(context.calls[1].requests[0].pages), [1, 2]);
  assert.equal(context.calls[1].requests[0].inputConfig.content, buffer);
  assert.equal(result.text, 'Nội dung OCR');
});

for (const options of [{ invalidPdf: true }, { pages: 6 }]) {
  test(`PDF ${options.invalidPdf ? 'không hợp lệ' : 'quá 5 trang'} vẫn bị từ chối trước khi gửi OCR`, async () => {
    const context = setup(options);
    await assert.rejects(context.extractText(Buffer.from('PDF'), 'application/pdf'), error => error.statusCode === 400);
    assert.equal(context.calls.length, 1);
  });
}

for (const option of ['failImport', 'failConstructor']) {
  test(`Có thể thử lại OCR sau lỗi ${option === 'failImport' ? 'nạp thư viện' : 'khởi tạo client'}`, async () => {
    const context = setup({ [option]: true });
    await assert.rejects(context.extractText(Buffer.from('ảnh'), 'image/png'));
    const result = await context.extractText(Buffer.from('ảnh'), 'image/png');
    assert.equal(result.text, 'Nội dung OCR');
    assert.equal(context.calls.length, 1);
  });
}
