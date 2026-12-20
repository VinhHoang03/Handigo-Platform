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
  await load('./src/scripts/seedTestData.cjs').seedTestData(password);
  const User = load('./src/models/user.model').default;
  const { Address } = load('./src/models/address.model');
  const { Location } = load('./src/models/location.model');
  const { Wallet } = load('./src/models/wallet.model');
  const { Voucher } = load('./src/models/voucher.model');
  const { Provider } = load('./src/models/provider.model');
  const customer = await User.findOne({ role: 'CUSTOMER' }).orFail();
  const provider = await User.findOne({ role: 'PROVIDER' }).orFail();
  const userId = provider._id;
  await Voucher.create({
    code: 'E2E20000', discountType: 'AMOUNT', discountValue: 20000,
    applicableOrderType: 'fixed_price', minOrderAmount: 100000,
    startAt: new Date(Date.now() - 86400000), endAt: new Date(Date.now() + 14 * 86400000),
    totalUsageLimit: 10, perUserLimit: 1, status: 'ACTIVE',
  });
  await Address.create({
    userId: customer._id, isDefault: true, recipientName: customer.fullName,
    recipientPhone: '0900000000', fullAddress: 'Địa chỉ giả lập kiểm thử đặt dịch vụ',
    province: 'Thành phố Đà Nẵng', ward: 'Phường Hải Châu', latitude: 16.06, longitude: 108.22,
  });
  await Wallet.updateOne({ userId }, { balance: 1000000 }, { runValidators: true });
  await Provider.updateOne({ userId }, { availabilityStatus: 'online' }, { runValidators: true });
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
