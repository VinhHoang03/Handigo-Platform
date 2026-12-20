import { test as base, expect, type Page } from '@playwright/test';

export { expect };
export const test = base.extend<{ provider: Page }>({
  provider: async ({ browser, baseURL }, providePage) => {
    const context = await browser.newContext({
      baseURL, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh',
      permissions: ['geolocation'], geolocation: { latitude: 16.06, longitude: 108.22 },
    });
    try {
      const page = await context.newPage();
      await page.route('**/api/locations/reverse-geocode**', route => route.fulfill({
        json: { success: true, data: { ward: 'Phường Hải Châu', province: 'Thành phố Đà Nẵng' } },
      }));
      await test.step('Thợ đăng nhập ở cửa sổ riêng', () => login(page, true, 'provider'));
      await providePage(page);
    } finally {
      await context.close();
    }
  },
});

export async function login(page: Page, valid = true, role: 'customer' | 'provider' = 'customer') {
  const password = process.env.HANDIGO_E2E_PASSWORD;
  if (!password) throw new Error('Thiếu mật khẩu tạm của Playwright.');
  // Chỉ kiểm tra đăng nhập bằng email. Không gọi SDK mạng xã hội hay bản đồ bên ngoài.
  await page.route(url => url.hostname !== '127.0.0.1', route => route.abort());
  await page.goto('/login');
  await page.locator('#login-email').fill(`${role}@handigo-test.invalid`);
  await page.locator('#login-password').fill(valid ? password : password + 'x');
  const [response] = await Promise.all([
    page.waitForResponse(r => r.url().endsWith('/api/auth/login') && r.request().method() === 'POST'),
    page.getByRole('button', { name: 'Đăng nhập', exact: true }).click(),
  ]);
  expect(response.status()).toBe(valid ? 200 : 401);
  if (valid) await expect(page).toHaveURL(new RegExp(`/${role}/?$`));
}
