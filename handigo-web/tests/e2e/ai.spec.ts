import { expect, login, test } from './fixtures/handigo';

test('Trợ lý tra số dư ví của khách và lưu lịch sử trò chuyện', async ({ page }) => {
  await login(page, true, 'ai-wallet');
  const open = page.getByRole('button', { name: 'Mở Trợ lý Handigo' });
  await open.click();
  const question = 'Số dư ví của tôi là bao nhiêu?';
  const answer = 'Số dư khả dụng của bạn là 500.000 đồng.';
  const panel = page.getByLabel('Trợ lý Handigo', { exact: true });
  await panel.getByRole('textbox', { name: 'Nội dung gửi cho Trợ lý Handigo' }).fill(question);
  const [reply] = await Promise.all([
    page.waitForResponse(r => r.url().endsWith('/api/ai/messages') && r.request().method() === 'POST'),
    panel.getByRole('button', { name: 'Gửi tin nhắn' }).click(),
  ]);
  expect(reply.ok(), (await reply.json()).message).toBeTruthy();
  await expect(panel.getByText(answer, { exact: true })).toBeVisible();
  await page.reload();
  await open.click();
  await expect(panel.getByText(question, { exact: true })).toBeVisible();
  await expect(panel.getByText(answer, { exact: true })).toBeVisible();
});
