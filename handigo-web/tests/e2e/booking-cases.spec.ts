import { expect, test } from './fixtures/handigo';
import { bookService, chooseSchedule, openPayment, submit } from './fixtures/booking';

test.describe.configure({ timeout: 180_000 });

test('Không có thợ trực tuyến thì khách không thể sang bước thanh toán', async ({ page }) => {
  const providers = await chooseSchedule(page, 1);
  expect(providers).toEqual([]);
  await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect(page.getByText(/Chưa có thợ đang nhận đơn phù hợp/).first()).toBeVisible();
  await expect(page).toHaveURL(/\/new\/location$/);
});

test('Chặn xác nhận khi chưa đồng ý chính sách, kiểm tra mã sai và gỡ mã giảm giá', async ({ page, provider }) => {
  await expect(provider).toHaveURL(/\/provider$/);
  await openPayment(page, 2);
  const confirm = page.getByRole('button', { name: /Xác nhận & Thanh toán/ });
  await expect(confirm).toBeDisabled();
  const vouchers = page.getByRole('combobox', { name: 'Voucher' });
  await expect(vouchers.getByRole('option', { name: 'Giảm 20.000đ' })).toBeAttached();
  const voucher = page.getByPlaceholder('Hoặc nhập mã voucher');
  await voucher.fill('KHONGTONTAI');
  await page.getByRole('button', { name: 'Áp dụng', exact: true }).click();
  await expect(page.getByText('Voucher không tồn tại hoặc không còn khả dụng.').first()).toBeVisible();
  const [preview] = await Promise.all([
    page.waitForResponse(r => r.url().endsWith('/api/orders/preview') && r.request().method() === 'POST' && r.request().postDataJSON().voucherCode === 'E2E20000'),
    vouchers.selectOption('E2E20000'),
  ]);
  expect((await preview.json()).data).toMatchObject({ voucherDiscountAmount: 20000, discountedAmount: 130000 });
  await expect(page.getByText('Giảm 20.000đ', { exact: true })).toBeVisible();
  const [original] = await Promise.all([
    page.waitForResponse(r => r.url().endsWith('/api/orders/preview') && r.request().method() === 'POST' && !r.request().postDataJSON().voucherCode),
    page.getByRole('button', { name: 'Gỡ', exact: true }).click(),
  ]);
  expect((await original.json()).data).toMatchObject({ voucherDiscountAmount: 0, discountedAmount: 150000 });
  await expect(voucher).toHaveValue('');
  await expect(confirm).toBeDisabled();
  await page.getByRole('checkbox', { name: /Tôi đã đọc/ }).check();
  await expect(confirm).toBeEnabled();
});

test('Khách không thể thanh toán khi Ví Handigo không đủ tiền', async ({ page, provider }) => {
  await expect(provider).toHaveURL(/\/provider$/);
  await openPayment(page, 3);
  await page.getByText('Ví Handigo', { exact: true }).click();
  await page.getByRole('checkbox', { name: /Tôi đã đọc/ }).check();
  const [payment] = await Promise.all([
    page.waitForResponse(r => r.url().endsWith('/api/payments/create') && r.request().method() === 'POST'),
    page.getByRole('button', { name: /Xác nhận & Thanh toán/ }).click(),
  ]);
  expect(payment.request().postDataJSON().method).toBe('WALLET');
  expect(payment.status()).toBe(409);
  expect((await payment.json()).message).toBe('Số dư ví không đủ để thanh toán');
  await expect(page.getByText(/Số dư ví không đủ/i).first()).toBeVisible();
  await expect(page).toHaveURL(/\/new\/payment$/);
});

test('Khách phải chọn lý do trước khi hủy đơn tiền mặt đã được thợ nhận', async ({ page, provider }) => {
  const order = await bookService(page, 4);
  await provider.bringToFront();
  const accepted = await submit(provider, 'Xác nhận lịch', /\/orders\/assignments\/[^/]+\/accept$/);
  expect(accepted.order).toMatchObject({ _id: order._id, status: 'accepted' });
  await page.bringToFront();
  const url = '/customer/bookings/' + order._id;
  await page.goto(url);
  await page.getByRole('button', { name: 'Hủy yêu cầu', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Hủy yêu cầu' });
  const confirm = dialog.getByRole('button', { name: 'Hủy yêu cầu', exact: true });
  await confirm.click();
  await expect(dialog.getByText('Vui lòng chọn lý do hủy đơn.')).toBeVisible();
  const reason = 'Không còn nhu cầu sử dụng dịch vụ';
  await dialog.getByRole('radio', { name: reason }).check();
  const [cancel] = await Promise.all([
    page.waitForResponse(r => r.url().endsWith('/api/orders/' + order._id + '/cancel') && r.request().method() === 'PATCH'),
    confirm.click(),
  ]);
  expect(cancel.status()).toBe(200);
  expect((await cancel.json()).data).toMatchObject({ _id: order._id, status: 'cancelled', cancellation: { reason } });
  await expect(dialog).toBeHidden();
  await page.goto(url);
  await expect(page.getByText(new RegExp(reason)).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hủy yêu cầu', exact: true })).toHaveCount(0);
});

test('Thợ từ chối lịch hẹn, đơn không được gán cho thợ đó', async ({ page, provider }) => {
  const order = await bookService(page, 5);
  await provider.bringToFront();
  const reject = await submit(provider, 'Từ chối', /\/orders\/assignments\/[^/]+\/reject$/);
  expect(reject.message).toBe('Đã từ chối yêu cầu nhận đơn.');
  await expect(provider.getByRole('button', { name: 'Xác nhận lịch' })).toBeHidden();
  await page.bringToFront();
  const [detail] = await Promise.all([
    page.waitForResponse(r => r.url().endsWith('/api/orders/' + order._id) && r.ok()),
    page.goto('/customer/bookings/' + order._id),
  ]);
  const current = (await detail.json()).data;
  expect(current._id).toBe(order._id);
  expect(current.providerId).toBeFalsy();
  expect(['created', 'cancelled']).toContain(current.status);
});
