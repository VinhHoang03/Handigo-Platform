const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const { randomBytes } = require('node:crypto');
const mongoose = require('mongoose');
const { configureTestProcess, startTestServer } = require('../src/scripts/testBackend.cjs');
const { MongoMemoryReplSet } = require(path.join(
  process.env.ADMIN_AI_TEST_RUNTIME || path.join(os.tmpdir(), 'handigo-admin-ai-test-runtime'),
  'node_modules/mongodb-memory-server',
));

test('Seed lặp lại an toàn, giữ dữ liệu cũ và đăng nhập được cả ba vai trò', async t => {
  const replica = await MongoMemoryReplSet.create({ replSet: { count: 1 }, binary: { version: '7.0.24' } });
  const original = process.env;
  let backend;
  t.after(async () => {
    process.env = original;
    if (backend) await backend.stop();
    else await mongoose.disconnect();
    await replica.stop();
  });
  configureTestProcess({ ...original, MONGO_URI: 'không dùng' });
  assert.equal(process.env.MONGO_URI, undefined);
  await mongoose.connect(replica.getUri('Handigo-Test'));
  const { seedTestData } = require('../src/scripts/seedTestData.cjs');
  const db = mongoose.connection.db;
  const password = randomBytes(16).toString('hex');
  const prior = { email: 'prior@example.invalid', fullName: 'Khách Cũ' };
  await db.collection('users').insertOne(prior);
  const wallet = { userId: prior._id, balance: 123 };
  await db.collection('wallets').insertOne(wallet);
  const collision = await db.collection('users').insertOne({ email: 'admin@handigo-test.invalid' });
  await assert.rejects(seedTestData(password), { code: 11000 });
  assert.equal(await db.collection('users').countDocuments(), 2);
  assert.equal(await db.collection('wallets').countDocuments(), 1);
  await db.collection('users').deleteOne({ _id: collision.insertedId });
  assert.equal(await seedTestData(password), 17);
  assert.equal(await seedTestData(password), 0);
  await assert.rejects(seedTestData(randomBytes(16).toString('hex')), /Mật khẩu mẫu/);
  assert.deepEqual(await db.collection('users').findOne({ _id: prior._id }), prior);
  assert.deepEqual(await db.collection('wallets').findOne({ _id: wallet._id }), wallet);
  assert.equal(await db.collection('orders').countDocuments(), 2);
  assert.equal(await db.collection('orderstatuses').countDocuments(), 6);
  assert.equal(await db.collection('providers').countDocuments({ verified: true }), 1);
  backend = await startTestServer(0);
  const url = 'http://127.0.0.1:' + backend.server.address().port;
  assert.equal((await fetch(url + '/ready')).status, 200);
  for (const role of ['CUSTOMER', 'PROVIDER', 'ADMIN']) {
    const email = role.toLowerCase() + '@handigo-test.invalid';
    const response = await fetch(url + '/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).user.role, role);
  }
});
