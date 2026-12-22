import { expect, login, type Buyer } from './handigo';
import type { Page } from '@playwright/test';

export async function chooseSchedule(page: Page, daysEarlier = 0, buyer: Buyer = 'customer') {
  await page.bringToFront();
  await login(page, true, buyer);
  await page.goto('/customer/bookings/new');
  const service = buyer.startsWith('quote-') ? 'Sửa máy lạnh mẫu' : 'Vệ sinh phòng mẫu';
  await page.getByRole('heading', { name: service, exact: true }).click();
  await page.getByRole('button', { name: /Tiếp tục bước 2/ }).click();
  await expect(page).toHaveURL(/\/new\/location$/);
  await expect(page.getByRole('button', { name: /Chọn địa chỉ Địa chỉ giả lập/ })).toBeVisible();
  // Hẹn vào ngày cuối trong tuần hiển thị để chạy được cả ngoài giờ đặt ngay.
  await page.getByRole('button', { name: 'Hẹn giờ' }).click();
  const picker = page.getByRole('dialog', { name: /Chọn ngày và giờ hẹn/ });
  const days = picker.getByRole('listbox', { name: 'Ngày' });
  await days.press('End');
  for (let i = 0; i < daysEarlier; i++) await days.press('ArrowUp');
  const hours = picker.getByRole('listbox', { name: 'Giờ' });
  await hours.press('Home');
  await hours.press('ArrowDown');
  await hours.press('ArrowDown');
  const [providers] = await Promise.all([
    page.waitForResponse(r => r.url().includes('/api/providers/nearby') && new URL(r.url()).searchParams.has('scheduledAt')),
    picker.getByRole('button', { name: 'Xác nhận' }).click(),
  ]);
  expect(providers.status()).toBe(200);
  return (await providers.json()).data as { id: string }[];
}

export async function openPayment(page: Page, daysEarlier = 0, buyer: Buyer = 'customer') {
  const providers = await chooseSchedule(page, daysEarlier, buyer);
  expect(providers.length).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect(page).toHaveURL(/\/new\/payment$/);
}

export async function bookService(page: Page, daysEarlier = 0, buyer: Buyer = 'customer') {
  await openPayment(page, daysEarlier, buyer);
  if (buyer === 'wallet') {
    await page.getByRole('combobox', { name: 'Voucher' }).selectOption('E2E20000');
    await expect(page.getByText('Giảm 20.000đ', { exact: true })).toBeVisible();
  }
  await page.getByText(buyer === 'customer' ? 'Tiền mặt' : 'Ví Handigo', { exact: true }).click();
  await page.getByRole('checkbox', { name: /Tôi đã đọc/ }).check();
  const [response, detail] = await Promise.all([
    page.waitForResponse(r => r.url().endsWith('/api/orders') && r.request().method() === 'POST').then(r => {
      expect(r.status()).toBe(201);
      return r;
    }),
    page.waitForResponse(r => /\/api\/orders\/[0-9a-f]{24}$/.test(r.url()) && r.request().method() === 'GET'),
    page.waitForResponse(r => r.url().endsWith('/api/payments/create') && r.request().method() === 'POST').then(async r => {
      if (!r.ok()) throw new Error('Thanh toán thất bại: ' + (await r.json()).message);
    }),
    page.getByRole('button', { name: /Xác nhận & Thanh toán/ }).click(),
  ]);
  const { data } = await response.json();
  expect(data._id).toBeTruthy();
  expect(data.paymentMethod).toBe(buyer === 'customer' ? 'cash' : 'wallet');
  expect(data.orderType).toBe('scheduled');
  expect(detail.status()).toBe(200);
  expect((await detail.json()).data._id).toBe(data._id);
  await expect(page).toHaveURL(/\/bookings\/(result|success)/);
  await expect(page.getByText(data.orderCode, { exact: true })).toBeVisible();
  return data;
}

export async function acceptSchedule(provider: Page, id: string) {
  await provider.bringToFront();
  const accepted = await submit(provider, 'Xác nhận lịch', /\/orders\/assignments\/[^/]+\/accept$/);
  expect(accepted.order).toMatchObject({ _id: id, status: 'accepted' });
}

export async function completeService(provider: Page, id: string) {
  await provider.bringToFront();
  const image = new URL('/favicon.png', provider.url()).href;
  await provider.route('**/api/orders/attachments', route => route.fulfill({
    status: 201, json: { success: true, data: { url: image } },
  }));
  await provider.getByLabel('Chọn ảnh hoàn thành').setInputFiles('public/favicon.png');
  const completed = await submit(provider, 'Xác nhận hoàn thành', '/api/orders/' + id + '/complete');
  expect(completed).toMatchObject({ _id: id, status: 'completed', completionEvidenceImages: [image] });
}

export async function submit(page: Page, button: string, path: string | RegExp) {
  const [response] = await Promise.all([
    page.waitForResponse(r => r.request().method() === 'POST' && (
      typeof path === 'string' ? r.url().endsWith(path) : path.test(r.url())
    )),
    page.getByRole('button', { name: button, exact: true }).click(),
  ]);
  const body = await response.json();
  expect(response.ok(), body.message).toBeTruthy();
  return body.data;
}
