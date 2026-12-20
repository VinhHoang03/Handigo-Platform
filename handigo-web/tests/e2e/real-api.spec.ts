import { test, expect, login } from './fixtures/handigo';

test('Sai mật khẩu hiển thị lỗi và giữ khách ở trang đăng nhập', async ({ page }) => {
  await login(page, false);
  await expect(page.getByText(/email hoặc mật khẩu không đúng/i).first()).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
});

test('Khách đăng nhập, mở trang đặt dịch vụ và bị chặn khỏi trang quản trị', async ({ page }) => {
  await login(page);
  await page.goto('/customer/bookings/new');
  await expect(page.getByRole('heading', { name: /Chọn loại dịch vụ/ })).toBeVisible();
  await page.goto('/admin/users');
  await expect(page).toHaveURL(/\/customer\/?$/);
});

test('Sau khi đăng xuất, khách phải đăng nhập lại để mở trang đặt dịch vụ', async ({ page }) => {
  await login(page);
  await page.getByRole('button', { name: 'Mở menu tài khoản' }).click();
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await expect(page.getByText('Xác nhận đăng xuất', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect(page).toHaveURL('/');
  await page.goto('/customer/bookings/new');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator('#login-email')).toBeVisible();
});
