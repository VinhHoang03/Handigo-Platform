import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

const web = fileURLToPath(new URL('../../', import.meta.url));
const backend = path.resolve(web, '../handigo-backend');
const load = createRequire(path.join(backend, 'package.json'));
const { configureTestProcess, startTestServer } = load('./src/scripts/testBackend.cjs');
const mongoose = load('mongoose');
const password = process.env.HANDIGO_E2E_PASSWORD;
const registrationCode = process.env.HANDIGO_E2E_OTP;
const port = Number(new URL(process.env.HANDIGO_E2E_URL).port);
if (!password) throw new Error('Chạy máy chủ qua Playwright để có tài khoản tạm.');

const replica = await MongoMemoryReplSet.create({
  replSet: { count: 1 }, binary: { version: '7.0.24' },
});
let api, vite, heartbeat;
async function close() {
  clearInterval(heartbeat);
  await vite?.close();
  if (api) await api.stop();
  else await mongoose.disconnect();
  await replica.stop();
}
try {
  process.chdir(backend);
  configureTestProcess(process.env);
  await mongoose.connect(replica.getUri('Handigo-Test'));
  // Mô phỏng riêng quyết định của mô hình. Công cụ đọc ví vẫn chạy qua backend và MongoDB tạm.
  process.env.GEMINI_API_KEY = randomUUID();
  const { GeminiProvider } = load('./src/ai/llm/providers/gemini.provider');
  GeminiProvider.prototype.generate = async ({ goal, conversation }) => {
    if (goal !== 'Số dư ví của tôi là bao nhiêu?') throw new Error('Câu hỏi ngoài dữ liệu mẫu.');
    const result = conversation.findLast(message => message.tool === 'get_my_wallet');
    if (!result) return { type: 'TOOL_CALL', tool: 'get_my_wallet', arguments: {} };
    const { balance } = JSON.parse(result.content);
    if (!Number.isFinite(balance)) throw new Error('Công cụ chưa trả số dư ví.');
    return { type: 'FINAL', message: 'Số dư khả dụng của bạn là ' + balance.toLocaleString('vi-VN') + ' đồng.' };
  };
  // Chỉ thay bộ sinh mã và việc gửi thư trong tiến trình Playwright, không gửi email ra ngoài.
  if (!/^\d{6}$/.test(registrationCode)) throw new Error('Thiếu mã đăng ký mẫu.');
  load('./src/utils/otp').generateOtp = () => registrationCode;
  load('./src/utils/mail').sendOtpEmail = async (recipient, _subject, code) => {
    if (recipient !== 'signup@handigo-test.invalid' || code !== registrationCode) {
      throw new Error('Thư xác thực không khớp kịch bản đăng ký.');
    }
  };
  await load('./src/scripts/seedTestData.cjs').seedTestData(password);
  const User = load('./src/models/user.model').default;
  const { Address } = load('./src/models/address.model');
  const { Location } = load('./src/models/location.model');
  const { Wallet } = load('./src/models/wallet.model');
  const { Voucher } = load('./src/models/voucher.model');
  const { Provider } = load('./src/models/provider.model');
  const { Service } = load('./src/models/service.model');
  const customer = await User.findOne({ role: 'CUSTOMER' }).orFail();
  const provider = await User.findOne({ role: 'PROVIDER' }).orFail();
  const userId = provider._id;
  await Voucher.create({
    code: 'E2E20000', discountType: 'AMOUNT', discountValue: 20000,
    applicableOrderType: 'fixed_price', minOrderAmount: 100000,
    startAt: new Date(Date.now() - 86400000), endAt: new Date(Date.now() + 14 * 86400000),
    totalUsageLimit: 10, perUserLimit: 1, status: 'ACTIVE',
  });
  const repair = await Service.create({
    categoryId: (await Service.findOne({ slug: 'e2e-ve-sinh-phong' }).orFail()).categoryId,
    name: 'Sửa máy lạnh mẫu', slug: 'e2e-sua-may-lanh', serviceType: 'variable_price', depositAmount: 50000,
  });
  // Tách ví theo kịch bản để giữ nguyên tài khoản thử lỗi thiếu tiền.
  const customers = [customer];
  const passwordHash = await load('bcrypt').hash(password, 10);
  const { Order } = load('./src/models/order.model');
  const { OrderStatus } = load('./src/models/orderStatus.model');
  for (const account of ['profile', 'address', 'dashboard']) {
    const buyer = await User.create({
      email: account + '@handigo-test.invalid', fullName: 'Khách Thử Hồ Sơ', role: 'CUSTOMER',
      passwordHash, status: 'active', isEmailVerified: true,
    });
    if (account !== 'dashboard') continue;
    // Tách số liệu thống kê khỏi các đơn phát sinh khi chạy những bài khác.
    const previousYear = new Date((new Date(Date.now() + 7 * 3600000).getUTCFullYear() - 1) + '-06-15T03:00:00Z');
    for (const [status, suffix, date] of [
      ['completed', 'NOW', new Date()], ['cancelled', 'VOID', new Date()], ['completed', 'OLD', previousYear],
    ]) {
      const sample = await Order.findOne({ orderCode: 'ORD-E2E-' + status.toUpperCase() }).orFail();
      // Tự ghi lịch sử theo ngày mẫu, tránh hook save tạo mốc hoàn thành tại thời điểm chạy.
      const [order] = await Order.insertMany([{
        customerId: buyer._id, orderCode: 'ORD-E2E-DASH-' + suffix, serviceId: sample.serviceId,
        orderType: 'scheduled', scheduledAt: date, bookingStatus: 'confirmed', status,
        addressSnapshot: sample.addressSnapshot, pricing: sample.pricing, readyForMatching: false,
        paymentMethod: 'cash', paymentStatus: sample.paymentStatus, createdAt: date, updatedAt: date,
      }]);
      await OrderStatus.create({
        orderId: order._id, status, statusVersion: 1, changedByRole: 'system', createdAt: date,
      });
    }
  }
  // Hồ sơ và tài khoản riêng cho các thao tác quản trị, tách khỏi luồng đặt đơn.
  const { ProviderApplication } = load('./src/models/providerApplication.model');
  await User.create({
    email: 'lock-test@handigo-test.invalid', fullName: 'Khách Thử Khóa', role: 'CUSTOMER',
    passwordHash, status: 'active', isEmailVerified: true,
  });
  for (const [account, fullName] of [['approve', 'Ứng Viên An'], ['reject', 'Ứng Viên Bình']]) {
    const applicant = await User.create({
      email: account + '@handigo-test.invalid', fullName, role: 'CUSTOMER',
      passwordHash, status: 'active', isEmailVerified: true,
      registrationIntent: 'PROVIDER', providerOnboardingStatus: 'PENDING_REVIEW', providerOnboardingStep: 3,
    });
    await ProviderApplication.create({
      userId: applicant._id, status: 'pending', applicationType: 'initial',
      description: 'Hồ sơ sửa máy lạnh kiểm thử', experienceYears: 2, serviceIds: [repair._id],
    });
  }
  for (const account of ['wallet', 'quote-repair', 'quote-refund', 'ai-wallet']) {
    const buyer = await User.create({
      email: account + '@handigo-test.invalid', fullName: 'Khách Thử Ví', role: 'CUSTOMER',
      passwordHash, status: 'active', isEmailVerified: true,
    });
    await Wallet.create({ userId: buyer._id, balance: 500000 });
    customers.push(buyer);
  }
  await Address.create(customers.map(buyer => ({
    userId: buyer._id, isDefault: true, recipientName: buyer.fullName,
    recipientPhone: '0900000000', fullAddress: 'Địa chỉ giả lập kiểm thử đặt dịch vụ',
    province: 'Thành phố Đà Nẵng', ward: 'Phường Hải Châu', latitude: 16.06, longitude: 108.22,
  })));
  await Wallet.updateOne({ userId }, { balance: 1000000 }, { runValidators: true });
  await Provider.updateOne({ userId }, {
    $set: { availabilityStatus: 'online' }, $addToSet: { serviceIds: repair._id },
  }, { runValidators: true });
  await Location.init();
  const location = await Location.create({
    userId, ownerType: 'provider', coordinates: { type: 'Point', coordinates: [108.221, 16.061] },
    lastUpdatedAt: new Date(),
  });
  // Duy trì vị trí như ứng dụng thợ đang trực tuyến trong suốt buổi demo.
  heartbeat = setInterval(() => {
    location.lastUpdatedAt = new Date();
    location.save().catch(() => clearInterval(heartbeat));
  }, 15000);
  heartbeat.unref();
  api = await startTestServer(0);
  const target = 'http://127.0.0.1:' + api.server.address().port;
  process.chdir(web);
  vite = await createServer({
    root: web, configFile: false, envFile: false, plugins: [react()],
    resolve: { alias: { '@': path.join(web, 'src') } },
    server: {
      host: '127.0.0.1', port, strictPort: true,
      proxy: {
        '/api': { target, changeOrigin: true, rewrite: url => url.replace(/^\/api/, '') },
        '/socket.io': { target, changeOrigin: true, ws: true },
      },
    },
  });
  await vite.listen();
  const shutdown = async () => {
    await close();
    process.exit(0);
  };
  if (!process.connected) await shutdown();
  process.once('disconnect', shutdown);
  process.send('ready');
} catch (error) {
  await close();
  throw error;
}
