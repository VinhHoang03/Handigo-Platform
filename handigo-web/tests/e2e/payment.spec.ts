import { expect, test } from './fixtures/handigo';
import { acceptSchedule, bookService, completeService, submit } from './fixtures/booking';
import type { Page } from '@playwright/test';

test.describe.configure({ timeout: 180_000 });

async function checkWallet(page: Page, balance: number) {
  const [overview, history] = await Promise.all([
    page.waitForResponse(r => r.url().endsWith('/api/wallets/me') && r.ok()),
    page.waitForResponse(r => new URL(r.url()).pathname === '/api/wallets/me/transactions' && r.ok()),
    page.goto('/customer/wallet'),
  ]);
  expect((await overview.json()).data.balance).toBe(balance);
  await expect(page.getByText('Số dư khả dụng', { exact: true })).toBeVisible();
  await expect(page.getByText('Số dư khả dụng', { exact: true }).locator('..')).toContainText(balance.toLocaleString('vi-VN'));
  return (await history.json()).data.items;
}

test('Thanh toán ví sau khi giảm giá, kiểm tra số dư và lịch sử giao dịch', async ({ page, provider }) => {
  await expect(provider).toHaveURL(/\/provider$/);
  let orderCreated = false;
  const latePreviews: string[] = [];
  page.on('response', response => {
    if (response.url().endsWith('/api/orders') && response.status() === 201) orderCreated = true;
  });
  page.on('request', request => {
    if (orderCreated && request.method() === 'POST' && request.url().endsWith('/api/orders/preview')) {
      latePreviews.push(request.url());
    }
  });
  const order = await bookService(page, 1, 'wallet');
  expect(orderCreated).toBe(true);
  expect(latePreviews, 'Không tính lại giá sau khi đã tạo đơn dùng voucher').toEqual([]);
  await acceptSchedule(provider, order._id);
  await page.bringToFront();
  const transactions = await checkWallet(page, 370000);
  expect(transactions).toHaveLength(1);
  expect(transactions[0]).toMatchObject({
    type: 'payment', direction: 'out', amount: 130000, balanceAfter: 370000, status: 'success',
  });
  await page.goto('/customer/bookings/' + order._id);
  await expect(page.getByText(order.orderCode, { exact: false }).first()).toBeVisible();
});

test('Khách đặt cọc bằng ví, thợ lập báo giá và khách xem hạng mục sửa chữa', async ({ page, provider }) => {
  const order = await bookService(page, 2, 'quote-repair');
  expect(order.inspectionRequired).toBe(true);
  expect(order.depositAmount).toBe(50000);
  await acceptSchedule(provider, order._id);
  await provider.goto('/provider/orders/' + order._id);
  await provider.context().setGeolocation({ latitude: 16.06, longitude: 108.22, accuracy: 5 });
  const endpoint = '/api/orders/' + order._id;
  await submit(provider, 'Đã đến nơi', endpoint + '/arrival');
  const item = 'Thay bộ lọc máy lạnh';
  await provider.getByLabel('Tên hạng mục', { exact: true }).first().fill(item);
  await provider.getByLabel('Đơn giá (VND)', { exact: true }).first().fill('250000');
  const quote = await submit(provider, 'Lưu lịch sử sửa chữa', endpoint + '/quotations');
  expect(quote.finalAmount).toBe(250000);
  await page.bringToFront();
  const [detail] = await Promise.all([
    page.waitForResponse(r => r.url().endsWith(endpoint + '/quotation') && r.ok()),
    page.goto('/customer/bookings/' + order._id),
  ]);
  expect((await detail.json()).data.quotation).toMatchObject({ _id: quote._id, finalAmount: 250000 });
  await expect(page.getByText(item, { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/200[.,]000/).first()).toBeVisible();
  await completeService(provider, order._id);
});

test('Khách hủy trước khi thợ nhận lịch và được hoàn đủ tiền cọc vào ví', async ({ page, provider }) => {
  await expect(provider).toHaveURL(/\/provider$/);
  const order = await bookService(page, 4, 'quote-refund');
  expect(order.depositAmount).toBe(50000);
  const before = await checkWallet(page, 450000);
  expect(before).toHaveLength(1);
  expect(before[0]).toMatchObject({ type: 'payment', direction: 'out', amount: 50000, status: 'success' });
  await page.goto('/customer/bookings/' + order._id);
  await page.getByRole('button', { name: 'Hủy yêu cầu', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Hủy yêu cầu' });
  await expect(dialog.getByText(/toàn bộ tiền cọc đã thanh toán/)).toBeVisible();
  await dialog.getByRole('radio', { name: 'Không còn nhu cầu sử dụng dịch vụ' }).check();
  const [cancel] = await Promise.all([
    page.waitForResponse(r => r.url().endsWith('/api/orders/' + order._id + '/cancel') && r.request().method() === 'PATCH'),
    dialog.getByRole('button', { name: 'Hủy yêu cầu', exact: true }).click(),
  ]);
  expect((await cancel.json()).data).toMatchObject({ _id: order._id, status: 'cancelled' });
  await expect(dialog).toBeHidden();
  const after = await checkWallet(page, 500000);
  expect(after).toHaveLength(2);
  expect(after).toContainEqual(expect.objectContaining({
    type: 'refund', direction: 'in', amount: 50000, balanceAfter: 500000, status: 'success',
  }));
});
