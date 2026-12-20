const http = require('node:http');
const { randomBytes } = require('node:crypto');
const mongoose = require('mongoose');
const { testDatabaseConfig } = require('./checkTestDatabase.cjs');

function configureTestProcess(env) {
  // Không truyền cấu hình dịch vụ thật từ terminal sang ứng dụng kiểm thử.
  const isolated = {};
  for (const key of ['PATH', 'SystemRoot', 'TEMP', 'TMP', 'HOME', 'USERPROFILE', 'TZ']) {
    if (env[key]) isolated[key] = env[key];
  }
  const random = () => randomBytes(32).toString('hex');
  process.env = {
    ...isolated, NODE_ENV: 'test', PORT: '5001', JWT_SECRET: random(),
    PAYOS_CLIENT_ID: random(), PAYOS_API_KEY: random(), PAYOS_CHECKSUM_KEY: random(),
  };
  require('ts-node/register/transpile-only');
}

async function startTestServer(port = 5001) {
  const app = require('../app').default;
  const { initSocket } = require('../sockets/initSocket');
  const server = http.createServer(app);
  const io = initSocket(server);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  return { server, async stop() {
    server.closeAllConnections();
    await io.close();
    await mongoose.disconnect();
  } };
}

async function main(mode) {
  const { value, database } = testDatabaseConfig(process.env);
  const password = process.env.TEST_SEED_PASSWORD;
  if (mode !== 'seed' && mode !== 'serve') throw new Error('Chế độ kiểm thử không hợp lệ.');
  if (process.env.PORT && process.env.PORT !== '5001') throw new Error('Đặt PORT=5001 cho backend kiểm thử.');
  if (mode === 'seed' && (!password || password.trim().length < 12 || Buffer.byteLength(password) > 72)) {
    throw new Error('Đặt TEST_SEED_PASSWORD riêng cho tài khoản mẫu, tối thiểu 12 ký tự và tối đa 72 byte.');
  }
  configureTestProcess(process.env);
  let failure = 'Không kết nối được database kiểm thử. Chạy npm run test:db:check.';
  try {
    await mongoose.connect(value, { dbName: database, serverSelectionTimeoutMS: 10000 });
    if (mongoose.connection.name !== database) throw new Error();
    if (mode === 'seed') {
      failure = 'Không tạo được dữ liệu mẫu. Kiểm tra quyền ghi, index, mật khẩu mẫu và dữ liệu trùng.';
      const { seedTestData } = require('./seedTestData.cjs');
      const count = await seedTestData(password);
      console.log(`Đã thêm ${count} bản ghi mẫu vào ${database}. Giữ nguyên các bản ghi đã có.`);
      await mongoose.disconnect();
      return;
    }
    failure = 'Không khởi động được backend kiểm thử. Kiểm tra cổng 5001 và các thư viện backend.';
    const { stop } = await startTestServer();
    console.log(`Backend kiểm thử dùng ${database} tại http://127.0.0.1:5001/ready`);
    const shutdown = () => stop().then(() => process.exit(0), () => process.exit(1));
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  } catch (error) {
    await mongoose.disconnect().catch(() => {});
    if (error?.code === 13) failure = `Thiếu quyền trên ${database}. Kiểm tra quyền readWrite.`;
    if (error?.code === 11000) failure = 'Dữ liệu mẫu trùng khóa duy nhất. Đã hủy giao dịch.';
    if (error?.code === 'SEED_PASSWORD_MISMATCH') failure = 'Dùng lại TEST_SEED_PASSWORD của lần tạo đầu tiên. Đã hủy giao dịch.';
    throw new Error(failure);
  }
}

if (require.main === module) {
  main(process.argv[2]).catch(error => {
    console.error(error.message);
    process.exit(1);
  });
}

module.exports = { configureTestProcess, startTestServer };
