import { expect, login } from './handigo';
import type { Page } from '@playwright/test';

export async function chooseSchedule(page: Page, daysEarlier = 0) {
  await page.bringToFront();
  await login(page);
  await page.goto('/customer/bookings/new');
  await page.getByRole('heading', { name: 'Vệ sinh phòng mẫu', exact: true }).click();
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

export async function openPayment(page: Page, daysEarlier = 0) {
  const providers = await chooseSchedule(page, daysEarlier);
  expect(providers.length).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect(page).toHaveURL(/\/new\/payment$/);
}

export async function bookService(page: Page, daysEarlier = 0) {
  await openPayment(page, daysEarlier);
  await page.getByText('Tiền mặt', { exact: true }).click();
  await page.getByRole('checkbox', { name: /Tôi đã đọc/ }).check();
  const [response, detail] = await Promise.all([
    page.waitForResponse(r => r.url().endsWith('/api/orders') && r.request().method() === 'POST').then(r => {
      expect(r.status()).toBe(201);
      return r;
    }),
    page.waitForResponse(r => /\/api\/orders\/[0-9a-f]{24}$/.test(r.url()) && r.request().method() === 'GET'),
    page.getByRole('button', { name: /Xác nhận & Thanh toán/ }).click(),
  ]);
  const { data } = await response.json();
  expect(data._id).toBeTruthy();
  expect(data.paymentMethod).toBe('cash');
  expect(data.orderType).toBe('scheduled');
  expect(detail.status()).toBe(200);
  expect((await detail.json()).data._id).toBe(data._id);
  await expect(page).toHaveURL(/\/bookings\/(result|success)/);
  await expect(page.getByText(data.orderCode, { exact: true })).toBeVisible();
  return data;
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
