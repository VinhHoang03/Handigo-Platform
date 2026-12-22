import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/handigo';
import { acceptSchedule, bookService } from './fixtures/booking';

async function openChat(page: Page, url: string) {
  await page.bringToFront();
  await page.goto(url);
  await page.getByRole('button', { name: 'Mở trò chuyện về đơn dịch vụ' }).click();
  const dialog = page.getByRole('dialog', { name: 'Trò chuyện' });
  await expect(dialog.getByPlaceholder('Nhập tin nhắn...')).toBeEnabled();
  return dialog;
}

test('Khách và thợ nhắn tin hai chiều theo đơn, mở lại vẫn thấy lịch sử', async ({ page, provider }) => {
  test.setTimeout(180_000);
  const order = await bookService(page, 4);
  await acceptSchedule(provider, order._id);
  const worker = await openChat(provider, '/provider/orders/' + order._id);
  const url = '/customer/bookings/' + order._id;
  const buyer = await openChat(page, url);
  const question = 'Anh đến đúng giờ hẹn được không?';
  const reply = 'Tôi sẽ đến đúng giờ và gọi khi tới cổng.';
  await buyer.getByPlaceholder('Nhập tin nhắn...').fill(question);
  await buyer.getByRole('button', { name: 'Gửi', exact: true }).click();
  await expect(worker.getByText(question, { exact: true })).toBeVisible();
  await provider.bringToFront();
  await worker.getByPlaceholder('Nhập tin nhắn...').fill(reply);
  await worker.getByRole('button', { name: 'Gửi', exact: true }).click();
  await expect(buyer.getByText(reply, { exact: true })).toBeVisible();

  const history = await openChat(page, url);
  await expect(history.getByText(question, { exact: true })).toBeVisible();
  await expect(history.getByText(reply, { exact: true })).toBeVisible();
});
