const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { renderToStaticMarkup } = require('react-dom/server');

const recipientUtils = {};
const utilsFile = path.join(__dirname, '../src/features/provider/utils/providerOrder.utils.ts');
vm.runInNewContext(ts.transpileModule(fs.readFileSync(utilsFile, 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
}).outputText, { exports: recipientUtils, require(name) {
  assert.equal(name, '@/utils/quotationPayment');
  return {};
} }, { filename: utilsFile });

const filename = path.join(__dirname, '../src/features/provider/components/orders/CustomerInformationCard.tsx');
const componentExports = {};
const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
vm.runInNewContext(code, { exports: componentExports, require(name) {
  if (name === 'react/jsx-runtime') return require(name);
  if (name === 'lucide-react') return { CalendarDays: () => null, MapPin: () => null, Phone: () => null,
    Ticket: () => null, User: () => null, Wrench: () => null };
  if (name.includes('providerOrder.utils')) return {
    formatDateTime: () => 'Ngày thử nghiệm',
    getOrderRecipient: recipientUtils.getOrderRecipient,
  };
  if (name.includes('InitialsAvatar')) return { InitialsAvatar: () => null };
  if (name.includes('ReliableImage')) return { ReliableImage: () => null };
  if (name.includes('imageUrl')) return { normalizeImageUrl: value => value };
  if (name.includes('CardTitle')) return { CardTitle: () => null };
  throw new Error(`Chưa giả lập ${name}`);
} });

for (const [name, phone, addressSnapshot, addressId, expected, excluded] of [
  ['ưu tiên số người nhận tại địa chỉ', '0773368198', { recipientPhone: '0345643125' }, { recipientPhone: '0345643125' }, '0345643125', '0773368198'],
  ['thiếu số người nhận mới dùng số tài khoản', '0773368198', undefined, {}, '0773368198', '0345643125'],
  ['thiếu số tài khoản lấy số đã lưu trên đơn', '', { recipientPhone: '0345643125' }, { recipientPhone: '0773368198' }, '0345643125', '0773368198'],
  ['đơn cũ không có snapshot lấy địa chỉ', undefined, undefined, { recipientPhone: '0345643125' }, '0345643125', '0773368198'],
]) {
  test(`Số thợ nhìn thấy ${name}`, () => {
    const html = renderToStaticMarkup(componentExports.CustomerInformationCard({
      customer: { fullName: 'Khách thử', phone }, addressLine: 'Địa chỉ thử', orderType: 'Theo lịch hẹn',
      // API đã ghép bản chụp địa chỉ vào addressId trước khi trả đơn cho thợ.
      order: { serviceId: { name: 'Vệ sinh điều hòa' }, customerId: { phone },
        addressId: addressSnapshot ?? addressId, addressSnapshot, orderCode: 'DON-THU' },
    }));
    assert.ok(html.includes(expected));
    assert.equal(html.includes(excluded), false);
  });
}
