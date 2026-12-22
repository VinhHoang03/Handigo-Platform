const { test } = require('node:test');
const assert = require('node:assert/strict');
const { checkTestDatabase } = require('../src/scripts/checkTestDatabase.cjs');

const uri = 'mongodb+srv://demo.mongodb.net/handigo-test?retryWrites=true';

test('Giữ nguyên tên Handigo-Test khi đọc danh sách collection', async () => {
  const value = uri.replace('handigo-test', 'Handigo-Test');
  class FakeClient {
    constructor(input) { this.database = new URL(input).pathname.slice(1); }
    async connect() {}
    db() {
      return {
        databaseName: this.database,
        listCollections: () => ({ toArray: async () => [{ name: 'users' }, { name: 'wallets' }] }),
      };
    }
    async close() {}
  }
  assert.equal(await checkTestDatabase({ NODE_ENV: 'test', MONGO_TEST_URI: value }, FakeClient), 2);
});

test('Phân biệt lỗi kết nối và liệt kê collection mà không lộ URI', async () => {
  for (const [connected, code, message, expected] of [
    [false, 18, '', /xác thực/],
    [false, 8000, 'bad auth', /xác thực/],
    [false, 'ENOTFOUND', '', /DNS/],
    [false, undefined, '', /Không kết nối/],
    [true, 13, '', /listCollections/],
    [true, 50, '', /Đã kết nối.*mã 50/],
  ]) {
    const failure = Object.assign(new Error(message + uri), { code });
    class FakeClient {
      async connect() { if (!connected) throw failure; }
      db() {
        return { databaseName: 'handigo-test', listCollections() { throw failure; } };
      }
      async close() {}
    }
    await assert.rejects(checkTestDatabase({ NODE_ENV: 'test', MONGO_TEST_URI: uri }, FakeClient),
      error => expected.test(error.message) && !error.message.includes(uri));
  }
});

test('Chỉ rõ phần URI cần sửa trước khi kết nối và không in URI', async () => {
  for (const [value, reason] of [
    [uri.replace('mongodb+srv', 'mongodb'), /mongodb\+srv/],
    [uri.replace('demo', '<cluster>'), /phần mẫu/],
    [uri.replace('mongodb.net', 'example.invalid'), /Địa chỉ cluster/],
    [uri.replace('handigo-test', ''), /Thiếu tên database/],
    [uri.replace('handigo-test', 'handigo_test'), /gạch ngang/],
    [uri.replace('handigo-test', 'khac'), /Đường dẫn database/],
    [uri.replace('handigo-test', 'FixNow'), /Đường dẫn database/],
    [uri.replace('handigo-test', 'Handigo-Test/'), /Đường dẫn database/],
    [uri + '#abc', /chưa mã hóa/],
    [uri + '&invalidOption=true', /Trình điều khiển/],
  ]) {
    await assert.rejects(checkTestDatabase({ NODE_ENV: 'test', MONGO_TEST_URI: value }),
      error => reason.test(error.message) && !error.message.includes(value));
  }
});

test('Chặn sai môi trường, URI thiếu tên, tên khác và không dùng cấu hình chính', async () => {
  let created = false;
  class UnexpectedClient { constructor() { created = true; } }
  for (const env of [
    { NODE_ENV: 'development', MONGO_TEST_URI: uri },
    { NODE_ENV: 'test', MONGO_URI: uri },
    { NODE_ENV: 'test', MONGO_TEST_URI: uri.replace('handigo-test', '') },
    { NODE_ENV: 'test', MONGO_TEST_URI: uri.replace('handigo-test', 'handigo_test') },
  ]) await assert.rejects(checkTestDatabase(env, UnexpectedClient));
  assert.equal(created, false);
});

test('Chỉ liệt kê tên collection và đóng kết nối kể cả khi Atlas trả lỗi', async () => {
  for (const fail of [false, true]) {
    let closed = false;
    class FakeClient {
      async connect() {}
      db() {
        return { databaseName: 'handigo-test', listCollections(filter, options) {
          assert.deepEqual(filter, {});
          assert.deepEqual(options, { nameOnly: true });
          if (fail) throw new Error(uri);
          return { toArray: async () => [{ name: 'users' }] };
        } };
      }
      async close() { closed = true; }
    }
    const check = checkTestDatabase({ NODE_ENV: 'test', MONGO_TEST_URI: uri }, FakeClient);
    if (fail) await assert.rejects(check, error => !error.message.includes(uri));
    else assert.equal(await check, 1);
    assert.equal(closed, true);
  }
});
