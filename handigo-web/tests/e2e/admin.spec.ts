import type { Locator, Page } from '@playwright/test';
import { expect, login, submitLogin, test } from './fixtures/handigo';

test.describe.configure({ timeout: 150_000 });

test.beforeEach(async ({ page }) => {
  await login(page, true, 'admin');
  await expect(page.getByRole('heading', { name: 'Tổng quan quản trị' })).toBeVisible();
});

async function confirmChange(page: Page, button: Locator, endpoint: RegExp) {
  const [response] = await Promise.all([
    page.waitForResponse(r => r.request().method() === 'PATCH' && endpoint.test(new URL(r.url()).pathname)),
    button.click(),
  ]);
  const body = await response.json();
  expect(response.ok(), body.message).toBeTruthy();
  return body.data;
}

async function checkRole(page: Page, name: string, role: string) {
  await page.goto('/admin/users');
  const row = page.getByRole('row').filter({ has: page.getByText(name, { exact: true }) });
  await expect(row.getByText(role, { exact: true })).toBeVisible();
}

test('Admin đăng nhập và tìm người dùng theo email', async ({ page }) => {
  await page.goto('/admin/users');
  const email = 'lock-test@handigo-test.invalid';
  await expect(page.getByText('Ứng Viên An', { exact: true })).toBeVisible();
  const [search] = await Promise.all([
    page.waitForResponse(r => {
      const url = new URL(r.url());
      return url.pathname === '/api/admin/users' && url.searchParams.get('keyword') === email;
    }),
    page.getByPlaceholder('Tìm theo tên hoặc email…').fill(email),
  ]);
  expect(search.ok()).toBeTruthy();
  expect((await search.json()).data.items).toEqual([expect.objectContaining({ email })]);
  await expect(page.getByText('Ứng Viên An', { exact: true })).toBeHidden();
  await expect(page.getByText(email, { exact: true })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: email })).toHaveCount(1);
});

const reviewPath = /^\/api\/admin\/provider-applications\/[^/]+\/review$/;

test('Admin phê duyệt hồ sơ và cấp vai trò thợ', async ({ page }) => {
  const name = 'Ứng Viên An';
  await page.goto('/admin/provider-applications');
  await page.getByRole('button', { name: 'Xem hồ sơ của ' + name }).click();
  const label = 'Phê duyệt nhà cung cấp';
  await page.getByRole('button', { name: label, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: label });
  await expect(dialog.getByText(new RegExp(name))).toBeVisible();
  const result = await confirmChange(page, dialog.getByRole('button', { name: label }), reviewPath);
  expect(result).toMatchObject({ status: 'approved', userId: { fullName: name } });
  await expect(page.getByText('Đã phê duyệt hồ sơ thành công').first()).toBeVisible();
  await checkRole(page, name, 'Thợ');
});

test('Admin từ chối hồ sơ phải nhập lý do và ghi chú, ứng viên vẫn là khách hàng', async ({ page }) => {
  const name = 'Ứng Viên Bình';
  await page.goto('/admin/provider-applications');
  await page.getByRole('button', { name: 'Xem hồ sơ của ' + name }).click();
  await page.getByRole('button', { name: 'Từ chối', exact: true }).click();
  const confirm = page.getByRole('button', { name: 'Xác nhận từ chối' });
  await expect(confirm).toBeDisabled();
  const reason = 'Thiếu thông tin bắt buộc';
  const notes = 'Vui lòng bổ sung thông tin chứng chỉ sửa chữa.';
  await page.getByRole('combobox', { name: /Lý do từ chối/ }).selectOption({ label: reason });
  await expect(confirm).toBeDisabled();
  await page.locator('#application-rejection-notes').fill(notes);
  const result = await confirmChange(page, confirm, reviewPath);
  expect(result).toMatchObject({
    status: 'rejected', userId: { fullName: name }, rejectionReason: reason, rejectionNotes: notes,
  });
  await expect(page.getByText('Đã từ chối hồ sơ', { exact: true }).first()).toBeVisible();
  await checkRole(page, name, 'Khách hàng');
});

test('Admin khóa và mở khóa tài khoản, khách chỉ đăng nhập được sau khi mở khóa', async ({ page, browser }) => {
  const name = 'Khách Thử Khóa';
  const changeStatus = async (action: string, status: string) => {
    await page.bringToFront();
    await page.getByRole('button', { name: action + ' ' + name, exact: true }).click();
    const dialog = page.getByRole('dialog', { name: action, exact: true });
    await expect(dialog.getByText(/lock-test@handigo-test\.invalid/)).toBeVisible();
    const result = await confirmChange(page, dialog.getByRole('button', { name: action }), /^\/api\/admin\/users\/[^/]+\/status$/);
    expect(result).toMatchObject({ fullName: name, status });
    await expect(dialog).toBeHidden();
  };
  await page.goto('/admin/users');
  await changeStatus('Khóa tài khoản', 'locked');
  const customer = await browser.newPage({ baseURL: new URL(page.url()).origin });
  try {
    const denied = await submitLogin(customer, 'lock-test');
    expect(denied.status()).toBe(403);
    await expect(customer.getByText(/Tài khoản không được phép đăng nhập/).first()).toBeVisible();
    await expect(customer).toHaveURL(/\/login$/);
    await changeStatus('Mở khóa tài khoản', 'active');
    await customer.bringToFront();
    await login(customer, true, 'lock-test');
    await expect(customer.getByRole('button', { name: 'Mở menu tài khoản' })).toBeVisible();
  } finally {
    await customer.close();
  }
});
