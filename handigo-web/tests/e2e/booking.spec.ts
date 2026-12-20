import { test, expect } from './fixtures/handigo';
import { bookService, submit } from './fixtures/booking';

test('Khách đặt lịch, thợ nhận và hoàn thành đơn tiền mặt, khách đánh giá', async ({ page, provider }) => {
  test.setTimeout(240_000);
  const order = await test.step('Khách chọn dịch vụ, giờ hẹn và tiền mặt', () => bookService(page));
  const id = order._id;
  const endpoint = '/api/orders/' + id;
  const customerUpdate = (status: string) => page.waitForResponse(async response => {
    if (!response.url().endsWith(endpoint) || response.request().method() !== 'GET' || !response.ok()) return false;
    return (await response.json()).data?.status === status;
  });

  await test.step('Thợ nhận đúng yêu cầu lịch hẹn của khách', async () => {
    await provider.bringToFront();
    const accepted = await submit(provider, 'Xác nhận lịch', /\/orders\/assignments\/[^/]+\/accept$/);
    expect(accepted.order).toMatchObject({ _id: id, status: 'accepted' });
    await provider.goto('/provider/orders/' + id);
    await expect(provider.getByRole('button', { name: 'Đã đến nơi' })).toBeVisible();
    await Promise.all([customerUpdate('accepted'), page.goto('/customer/bookings/' + id)]);
  });

  await test.step('Thợ xác nhận GPS và bắt đầu làm việc', async () => {
    await provider.bringToFront();
    await provider.context().setGeolocation({ latitude: 16.06, longitude: 108.22, accuracy: 5 });
    const arrived = await submit(provider, 'Đã đến nơi', endpoint + '/arrival');
    expect(arrived.arrival.providerId).toBeTruthy();
    const [started] = await Promise.all([
      submit(provider, 'Bắt đầu làm việc', endpoint + '/start'),
      customerUpdate('in_progress'),
    ]);
    expect(started).toMatchObject({ _id: id, status: 'in_progress' });
  });

  await test.step('Thợ chọn ảnh nghiệm thu và hoàn thành công việc', async () => {
    const image = new URL('/favicon.png', provider.url()).href;
    await provider.route('**/api/orders/attachments', route => route.fulfill({
      status: 201, json: { success: true, data: { url: image } },
    }));
    await provider.getByLabel('Chọn ảnh hoàn thành').setInputFiles('public/favicon.png');
    const [completed] = await Promise.all([
      submit(provider, 'Xác nhận hoàn thành', endpoint + '/complete'),
      customerUpdate('completed'),
    ]);
    expect(completed).toMatchObject({ _id: id, status: 'completed', completionEvidenceImages: [image] });
  });

  await test.step('Thợ xác nhận đã thu tiền mặt', async () => {
    await provider.getByRole('button', { name: 'Xác nhận đã thanh toán' }).click();
    const paid = await submit(provider, 'Xác nhận', endpoint + '/cash-payment/confirm');
    expect(paid).toMatchObject({ _id: id, paymentStatus: 'paid', paymentMethod: 'cash' });
    // Bộ dữ liệu tạm chỉ có giao dịch thu nhập phát sinh từ đơn vừa tạo.
    await expect(provider.getByText('Đã xác nhận nhận tiền mặt', { exact: true })).toBeVisible();
    // Chỉ đọc phản hồi của trang mới, tránh yêu cầu cập nhật từ trang chi tiết đang đóng.
    await provider.goto('/provider', { waitUntil: 'commit' });
    const overview = await provider.waitForResponse(r => r.url().endsWith('/api/dashboard/overview') && r.ok());
    expect(paid.pricing.providerEarningAmount).toBeGreaterThan(0);
    expect((await overview.json()).data.monthlyEarnings).toBe(paid.pricing.providerEarningAmount);
  });

  await test.step('Khách gửi đánh giá và thợ xem đánh giá mới', async () => {
    await page.bringToFront();
    await page.goto('/customer/orders/' + id + '/feedback');
    // Đánh giá bằng sao để không phụ thuộc dịch vụ kiểm duyệt bình luận bên ngoài.
    await page.getByRole('button', { name: '5 sao', exact: true }).click();
    const feedback = await submit(page, 'Gửi đánh giá', '/api/feedback');
    expect(feedback.rating).toBe(5);
    await expect(page.getByRole('heading', { name: 'Đánh giá của bạn' })).toBeVisible();
    await provider.bringToFront();
    const [list] = await Promise.all([
      provider.waitForResponse(r => r.url().includes('/api/feedback/provider/me') && r.ok()),
      provider.goto('/provider/feedbacks'),
    ]);
    expect((await list.json()).data.items).toContainEqual(expect.objectContaining({ _id: feedback._id, rating: 5 }));
    await expect(provider.getByLabel('5 trên 5 sao').first()).toBeVisible();
  });
});
