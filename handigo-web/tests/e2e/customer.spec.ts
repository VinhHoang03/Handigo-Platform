import { expect, login, test } from './fixtures/handigo';
import type { Page } from '@playwright/test';

async function fillRegistration(page: Page, email: string) {
  await page.route(url => url.hostname !== '127.0.0.1', route => route.abort());
  await page.goto('/register');
  const password = process.env.HANDIGO_E2E_PASSWORD;
  if (!password) throw new Error('Thiếu mật khẩu tạm của Playwright.');
  await page.locator('#register-name').fill('Khách Đăng Ký');
  await page.locator('#register-email').fill(email);
  await page.locator('#register-phone').fill('0900000011');
  await page.locator('#register-password').fill(password);
  const confirm = page.locator('#register-confirm-password');
  const register = page.getByRole('button', { name: 'Đăng ký', exact: true });
  await confirm.fill(password);
  return { register, confirm, password };
}

test('Đăng ký chặn mật khẩu không khớp và email đã được sử dụng', async ({ page }) => {
  const { register, confirm, password } = await fillRegistration(page, 'customer@handigo-test.invalid');
  await confirm.fill(password + 'x');
  await register.click();
  await expect(page.getByText('Mật khẩu xác nhận không khớp.').first()).toBeVisible();
  await confirm.fill(password);
  const [result] = await Promise.all([
    page.waitForResponse(r => r.url().endsWith('/api/auth/register') && r.request().method() === 'POST'),
    register.click(),
  ]);
  expect(result.status()).toBe(409);
  await expect(page.getByText(/Email đã được đăng ký/).first()).toBeVisible();
  await expect(page.locator('#register-otp')).toHaveCount(0);
});

test('Khách đăng ký mới, xác thực OTP rồi đăng nhập thành công', async ({ page }) => {
  const { register } = await fillRegistration(page, 'signup@handigo-test.invalid');
  const code = process.env.HANDIGO_E2E_OTP;
  if (!code) throw new Error('Thiếu mã đăng ký mẫu.');
  await register.click();
  const otp = page.locator('#register-otp');
  await otp.fill(code);
  const [verified] = await Promise.all([
    page.waitForResponse(r => r.url().endsWith('/api/auth/verify-register-otp') && r.request().method() === 'POST'),
    page.getByRole('button', { name: 'Xác thực OTP', exact: true }).click(),
  ]);
  expect(verified.ok()).toBeTruthy();
  await expect(page).toHaveURL(/\/login$/);
  await login(page, true, 'signup');
  await expect(page.getByRole('button', { name: 'Mở menu tài khoản' })).toBeVisible();
});

test('Khách sửa họ tên, kiểm tra dữ liệu hợp lệ và lưu sau khi tải lại', async ({ page }) => {
  await login(page, true, 'profile');
  await page.goto('/customer/profile');
  const edit = page.getByRole('button', { name: 'Chỉnh sửa hồ sơ' });
  await edit.click();
  const name = page.locator('#user-profile-full-name');
  const save = page.getByRole('button', { name: 'Lưu thay đổi' });
  await name.fill('Khách 123');
  await save.click();
  await expect(page.getByText('Họ và tên chỉ được chứa chữ cái và khoảng trắng.')).toBeVisible();
  await name.fill('Nguyễn   Minh An');
  const [result] = await Promise.all([
    page.waitForResponse(r => r.url().endsWith('/api/users/profile') && r.request().method() === 'PUT'),
    save.click(),
  ]);
  expect(result.ok()).toBeTruthy();
  expect((await result.json()).data.fullName).toBe('Nguyễn Minh An');
  await expect(edit).toBeVisible();
  await page.reload();
  await edit.click();
  await expect(name).toHaveValue('Nguyễn Minh An');
});

test('Dashboard thống kê đơn và chi tiêu theo tháng, năm và toàn bộ thời gian', async ({ page }) => {
  await login(page, true, 'dashboard');
  const [response] = await Promise.all([
    page.waitForResponse(r => r.url().endsWith('/api/dashboard/customer') && r.ok()),
    page.goto('/customer/dashboard'),
  ]);
  const orders = (await response.json()).data;
  expect(orders).toHaveLength(3);
  expect(orders).toContainEqual(expect.objectContaining({ status: 'cancelled', spent: 0 }));
  const period = page.getByRole('combobox', { name: 'Kỳ thống kê' });
  for (const [value, placed, completed, spent] of [
    ['month', 2, 1, '150.000đ'], ['year', 2, 1, '150.000đ'],
    ['lastYear', 1, 1, '150.000đ'], ['all', 3, 2, '300.000đ'],
  ] as const) {
    await period.selectOption(value);
    for (const [label, amount] of [['Đơn đã đặt', placed], ['Đơn hoàn thành', completed], ['Tổng chi tiêu', spent]] as const) {
      await expect(page.locator('section').filter({ has: page.getByText(label, { exact: true }) })
        .getByText(String(amount), { exact: true })).toBeVisible();
    }
  }
});

test('Khách thêm, sửa và xóa địa chỉ đã lưu', async ({ page }) => {
  await login(page, true, 'address');
  // Dùng địa danh và tọa độ mẫu. Việc lưu, đọc và xóa đều qua API địa chỉ thật.
  const province = 'Thành phố Đà Nẵng';
  const ward = 'Phường Hải Châu';
  const mockLocation = (path: string, data: unknown) => page.route('**/api/' + path, route =>
    route.fulfill({ json: { success: true, data } }));
  await mockLocation('vietnam-addresses/provinces', [{ name: province, code: 48 }]);
  await mockLocation('vietnam-addresses/provinces/48/wards', [{ name: ward, code: 20194 }]);
  await mockLocation('locations/autocomplete**', []);
  await mockLocation('locations/geocode', { latitude: 16.06, longitude: 108.22 });
  await page.goto('/customer/profile');
  const empty = page.getByRole('button', { name: /Bạn chưa có địa chỉ/ });
  await empty.click();
  await page.getByLabel('Tên người nhận', { exact: true }).fill('Khách Thử Địa Chỉ');
  await page.getByLabel('Số điện thoại người nhận').fill('0900000022');
  await page.getByRole('button', { name: 'Văn phòng', exact: true }).click();
  await page.locator('#address-province').click();
  await page.getByRole('option', { name: province }).click();
  await page.locator('#address-ward').click();
  await page.getByRole('option', { name: ward }).click();
  const street = '12 Đường Kiểm Thử';
  await page.getByPlaceholder('Nhập số nhà, tên đường, tòa nhà...').fill(street);
  const save = async (method: string, path: string) => {
    await page.getByRole('button', { name: 'Tiếp tục xác nhận vị trí' }).click();
    const [result] = await Promise.all([
      page.waitForResponse(r => r.url().endsWith(path) && r.request().method() === method),
      page.getByRole('button', { name: 'Xác nhận vị trí và lưu' }).click(),
    ]);
    const body = await result.json();
    expect(result.ok(), body.message).toBeTruthy();
    return body.data;
  };
  const created = await save('POST', '/api/addresses');
  expect(created.fullAddress).toContain(street);
  const path = '/api/addresses/' + (created._id ?? created.id);
  const edit = page.getByRole('button', { name: 'Chỉnh sửa địa chỉ', exact: true });
  await edit.click();
  const note = 'Gọi khi đến cổng';
  await page.locator('#address-note').fill(note);
  expect((await save('PUT', path)).note).toBe(note);
  await page.reload();
  await edit.click();
  await expect(page.locator('#address-note')).toHaveValue(note);
  await page.getByRole('dialog', { name: 'Cập nhật địa chỉ' }).getByRole('button', { name: 'Hủy', exact: true }).click();
  await page.getByRole('button', { name: 'Xóa địa chỉ', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Xóa địa chỉ' });
  await expect(dialog).toContainText(street);
  const [removed] = await Promise.all([
    page.waitForResponse(r => r.url().endsWith(path) && r.request().method() === 'DELETE'),
    dialog.getByRole('button', { name: 'Xác nhận' }).click(),
  ]);
  expect(removed.ok()).toBeTruthy();
  await expect(empty).toBeVisible();
});
