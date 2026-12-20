const { MongoClient } = require('mongoose').mongo;
const isTestDatabase = name => name === 'Handigo-Test' || name === 'handigo-test';

function testDatabaseConfig(env) {
  if (env.NODE_ENV !== 'test' || !env.MONGO_TEST_URI) {
    throw new Error('Cần NODE_ENV=test và MONGO_TEST_URI trong handigo-backend/.env.test.local.');
  }
  const value = env.MONGO_TEST_URI;
  if (!/^mongodb\+srv:\/\//i.test(value)) {
    throw new Error('MONGO_TEST_URI phải bắt đầu bằng mongodb+srv://. Hãy lấy chuỗi SRV từ Atlas → Connect → Drivers.');
  }
  if (/[<>]/.test(value)) {
    throw new Error('URI còn dấu < hoặc >. Thay các phần mẫu bằng giá trị thật và mã hóa ký tự đặc biệt trong thông tin đăng nhập.');
  }
  let uri;
  try {
    uri = new URL(value);
  } catch {
    throw new Error('Không phân tích được MONGO_TEST_URI. Kiểm tra cú pháp URI và mã hóa ký tự đặc biệt trong tên đăng nhập, mật khẩu.');
  }
  if (value.includes('#') || /\s/.test(value)) {
    throw new Error('URI chứa dấu # hoặc khoảng trắng chưa mã hóa. Kiểm tra lại thông tin đăng nhập và các tham số.');
  }
  if (!uri.hostname.toLowerCase().endsWith('.mongodb.net') || uri.port) {
    throw new Error('Địa chỉ cluster Atlas phải kết thúc bằng .mongodb.net và không có số cổng trong chuỗi SRV.');
  }
  if (!uri.pathname || uri.pathname === '/') {
    throw new Error('Thiếu tên database. Thêm /Handigo-Test hoặc /handigo-test theo đúng tên trong Compass.');
  }
  if (uri.pathname === '/handigo_test') {
    throw new Error('Tên database cần dấu gạch ngang. Dùng /Handigo-Test hoặc /handigo-test theo đúng tên trong Compass.');
  }
  const database = uri.pathname.slice(1);
  if (!isTestDatabase(database)) {
    throw new Error('Đường dẫn database phải là /Handigo-Test hoặc /handigo-test, đúng chữ hoa và chữ thường trong Compass, không thêm dấu / ở cuối.');
  }
  return { value, database };
}

async function checkTestDatabase(env, Client = MongoClient) {
  const { value, database } = testDatabaseConfig(env);
  let client;
  try {
    client = new Client(value, { serverSelectionTimeoutMS: 10000, maxPoolSize: 1 });
  } catch {
    throw new Error('Trình điều khiển MongoDB từ chối URI. Kiểm tra mã hóa thông tin đăng nhập và các tham số sau dấu ?.');
  }
  let connected = false;
  try {
    const db = client.db();
    if (db.databaseName !== database) throw new Error();
    await client.connect();
    connected = true;
    const collections = await db.listCollections({}, { nameOnly: true }).toArray();
    return collections.length;
  } catch (error) {
    const code = error?.code;
    if (code === 18 || /bad auth|authentication failed/i.test(error?.message ?? '')) {
      throw new Error('Atlas từ chối xác thực. Kiểm tra tên Database User, mật khẩu đã mã hóa ký tự đặc biệt và authSource.');
    }
    if (code === 13) {
      throw new Error(`Atlas từ chối thao tác (mã 13). Kiểm tra quyền listCollections trên ${database} của Database User.`);
    }
    if (['ENOTFOUND', 'ENODATA', 'EAI_AGAIN', 'ESERVFAIL'].includes(code) ||
        ['querySrv', 'queryTxt'].includes(error?.syscall)) {
      throw new Error('Tra cứu DNS thất bại. Kiểm tra địa chỉ cluster và khả năng phân giải bản ghi SRV/TXT trên mạng đang dùng.');
    }
    const detail = Number.isInteger(code) ? ` (mã ${code})` : '';
    if (connected) throw new Error(`Đã kết nối nhưng không đọc được danh sách collection của ${database}${detail}.`);
    throw new Error(`Không kết nối được tới Atlas${detail}. Kiểm tra trạng thái cluster, mạng và kết nối TLS.`);
  } finally {
    await client.close().catch(() => { throw new Error('Không thể đóng kết nối kiểm thử.'); });
  }
}

if (require.main === module) {
  checkTestDatabase(process.env).then(count => {
    const database = new URL(process.env.MONGO_TEST_URI).pathname.slice(1);
    console.log(`Đã kết nối ${database} và đọc danh sách gồm ${count} collection.`);
    if (!count) console.warn('Chưa thấy collection nào. Đối chiếu cluster và từng chữ hoa, chữ thường của tên database với Compass.');
  }).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { checkTestDatabase, testDatabaseConfig, isTestDatabase };
