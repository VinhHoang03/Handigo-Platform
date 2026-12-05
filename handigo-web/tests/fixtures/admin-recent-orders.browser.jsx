import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { DashboardRecentOrders } from '../../src/features/admin/components/dashboard/DashboardRecentOrders';

createRoot(document.getElementById('root')).render(<MemoryRouter><DashboardRecentOrders /></MemoryRouter>);
const check = (value, message) => { if (!value) throw Error(message); };
async function until(check) {
  for (let i = 0; i < 150; i++) { if (check()) return; await new Promise(resolve => setTimeout(resolve, 20)); }
  throw Error('Quá thời gian chờ danh sách đơn.');
}
(async () => {
  await until(() => document.querySelectorAll('article li').length === 5);
  check(document.body.textContent.includes('ORD-25') && document.body.textContent.includes('Xem tất cả đơn hàng (25)'), 'Thiếu mã đơn mới nhất hoặc tổng số đơn.');
  check(document.querySelector('a[href="/admin/orders"]'), 'Phải có liên kết sang trang đơn hàng.');
  document.querySelector('article li button').click();
  await until(() => document.querySelector('[role="dialog"]'));
  check(document.querySelector('[role="dialog"]').textContent.includes('order-25'), 'Mở sai chi tiết đơn.');
  document.documentElement.setAttribute('data-sidebar-passed', 'true');
})().catch(error => document.documentElement.setAttribute('data-sidebar-error', error.message));
