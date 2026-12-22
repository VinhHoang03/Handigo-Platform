const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const mongoose = require('mongoose');
const { configureTestProcess } = require('../src/scripts/testBackend.cjs');
const { MongoMemoryServer } = require(path.join(
  process.env.ADMIN_AI_TEST_RUNTIME || path.join(os.tmpdir(), 'handigo-admin-ai-test-runtime'),
  'node_modules/mongodb-memory-server',
));

test('Thu nhập theo đơn đã quyết toán và biến động ví của đúng thợ', async t => {
  const db = await MongoMemoryServer.create({ binary: { version: '7.0.24' } });
  t.after(async () => {
    await mongoose.disconnect();
    await db.stop();
  });
  configureTestProcess(process.env);
  await mongoose.connect(db.getUri('Handigo-Test'));
  const { getProviderEarnings, getProviderOverview } = require('../src/services/dashboard.service.ts');
  const { getWalletTransactionHistory } = require('../src/services/wallet.service.ts');
  const { Order } = require('../src/models/order.model.ts');
  const { RepairQuotation } = require('../src/models/repairQuotation.model.ts');
  const { WalletTransaction } = require('../src/models/walletTransaction.model.ts');
  const { Provider } = require('../src/models/provider.model.ts');
  const { default: User } = require('../src/models/user.model.ts');
  const id = () => new mongoose.Types.ObjectId();
  const userId = id(), providerId = id(), walletId = id(), currentQuotationId = id();
  const user = { role: 'PROVIDER', id: String(userId) };
  await User.collection.insertOne({ _id: userId, status: 'active' });
  await Provider.collection.insertOne({ _id: providerId, userId, isDeleted: false });
  const createdAt = new Date('2026-11-01T17:01Z');
  const query = { fromDate: new Date('2026-11-01T17:00Z'), toDate: new Date('2026-11-02T16:59:59Z'), page: 1, limit: 2 };
  const order = { providerId, status: 'completed', paymentStatus: 'paid', isDeleted: false, createdAt: new Date('2026-10-20') };
  const cash = id(), bank = id(), repair = id(), unpaid = id(), other = id();
  await Order.collection.insertMany([
    { ...order, _id: cash, orderCode: 'cash', paymentMethod: 'cash', pricing: { providerEarningAmount: 80, platformCommissionAmount: 20 } },
    { ...order, _id: bank, orderCode: 'bank', paymentMethod: 'bank' },
    { ...order, _id: repair, orderCode: 'repair', paymentMethod: 'wallet', inspectionRequired: true, currentQuotationId },
    { ...order, _id: unpaid, orderCode: 'unpaid', paymentStatus: 'unpaid' },
    { ...order, _id: other, orderCode: 'other', providerId: id() },
  ]);
  await RepairQuotation.collection.insertOne({
    _id: currentQuotationId, quotationCode: "Q-001", providerId, orderId: repair, isDeleted: false,
    directPaymentConfirmedAt: new Date('2026-10-31'), directPaymentConfirmedAmount: 300,
  });
  const tx = { userId, walletId, createdAt, status: 'success', isDeleted: false, direction: 'in', type: 'provider_earning', amount: 100 };
  const metadata = { paymentMethod: 'bank', grossAmount: 100, platformFee: 10, netEarning: 90, affectsWalletBalance: true };
  await WalletTransaction.collection.insertMany([
    { ...tx, relatedOrderId: cash, metadata: { paymentMethod: 'cash', affectsWalletBalance: false } },
    { ...tx, relatedOrderId: cash, type: 'platform_fee', direction: 'out', amount: 20 },
    { ...tx, relatedOrderId: bank, metadata, balanceAfter: 200 },
    { ...tx, relatedOrderId: bank, metadata, type: 'platform_fee', direction: 'out', amount: 10, balanceAfter: 190 },
    { ...tx, relatedOrderId: repair, metadata: { netEarning: 100, platformFee: 5 } },
    { ...tx, relatedOrderId: repair, type: 'platform_fee', amount: 5, direction: 'out', metadata: { systemRevenueOnly: true } },
    { ...tx, relatedOrderId: repair, metadata: { affectsWalletBalance: false, netEarning: 100, platformFee: 5 } },
    { ...tx, relatedOrderId: other, userId: id() },
    { ...tx, type: 'deposit' }, { ...tx, type: 'provider_weekly_reward' },
    { ...tx, type: 'deposit', status: 'pending' },
  ]);
  const online = id(), quotationId = id();
  await Order.collection.insertOne({ ...order, _id: online, orderCode: 'online', paymentMethod: 'bank',
    inspectionRequired: true, currentQuotationId: quotationId });
  await WalletTransaction.collection.insertMany([
    { ...tx, relatedOrderId: online, createdAt: new Date('2026-10-15'), metadata: { netEarning: 100 } },
    { ...tx, relatedOrderId: online, amount: 250, metadata: { quotationId: String(quotationId) } },
  ]);
  const first = await getProviderEarnings(user, query);
  assert.deepEqual(first.completedOrders, { count: 4, amount: 920, grossAmount: 955, directAmount: 380 });
  assert.deepEqual(first.earningsByDay, [{ day: '2026-11-02', amount: 920, grossAmount: 955, count: 4 }]);
  assert.equal(first.recentTransactions.pagination.totalPages, 2);
  const second = await getProviderEarnings(user, { ...query, page: 2 });
  const rows = [...first.recentTransactions.items, ...second.recentTransactions.items];
  assert.deepEqual(rows.map(row => row.amount).sort((a, b) => a - b), [80, 90, 350, 400]);
  assert.equal((await getProviderOverview(user, query)).monthlyEarnings, 920);
  const { walletTransactionQuerySchema } = require('../src/validations/wallet.validator.ts');
  const out = await getWalletTransactionHistory(user, walletTransactionQuerySchema.parse({
    ...query, direction: 'out', groupSettlements: 'true', status: 'success',
  }));
  assert.deepEqual(out.items.map(row => row.amount), [20]);
  const deposits = await getWalletTransactionHistory(user, { ...query, status: 'success', type: 'deposit' });
  assert.equal(deposits.pagination.total, 1);
  const history = await getWalletTransactionHistory(user, { ...query, limit: 20, groupSettlements: true });
  assert.equal(history.pagination.total, 6);
  assert.deepEqual(history.items.filter(row => row.type === 'provider_earning').map(row => row.amount).sort((a, b) => a - b), [90, 100, 250]);

  // Hai đơn báo giá không có cọc vào ví thợ, một đơn cũ từng có dòng 0 đồng.
  const directOrder = id(), paidOrder = id(), directQuote = id(), paidQuote = id();
  const inspection = { ...order, inspectionRequired: true, paymentMethod: 'wallet',
    pricing: { providerEarningAmount: 0, platformCommissionAmount: 50 } };
  await Order.collection.insertMany([
    { ...inspection, _id: directOrder, orderCode: 'direct', currentQuotationId: directQuote },
    { ...inspection, _id: paidOrder, orderCode: 'paid', currentQuotationId: paidQuote },
  ]);
  await WalletTransaction.collection.insertMany([
    { ...tx, relatedOrderId: directOrder, amount: 0, metadata: { netEarning: 0, platformFee: 50, grossAmount: 50 } },
    { ...tx, relatedOrderId: directOrder, type: 'platform_fee', direction: 'out', amount: 50,
      metadata: { systemRevenueOnly: true, netEarning: 0 } },
    { ...tx, relatedOrderId: paidOrder, type: 'platform_fee', direction: 'out', amount: 50,
      metadata: { systemRevenueOnly: true, netEarning: 0, settlementWithoutCredit: true } },
  ]);
  for (const groupSettlements of [true, false]) {
    const before = await getWalletTransactionHistory(user, { ...query, groupSettlements, type: 'provider_earning' });
    assert.equal(before.pagination.total, 3);
  }
  assert.equal((await getProviderEarnings(user, query)).completedOrders.count, 4);
  await RepairQuotation.collection.insertOne({
    _id: directQuote, quotationCode: "Q-002", providerId, orderId: directOrder, isDeleted: false,
    directPaymentConfirmedAt: createdAt, directPaymentConfirmedAmount: 200,
  });
  await WalletTransaction.collection.insertOne({
    ...tx, relatedOrderId: paidOrder, amount: 300, metadata: { quotationId: String(paidQuote) },
  });
  const after = await getProviderEarnings(user, { ...query, limit: 20 });
  assert.deepEqual(after.completedOrders, { count: 6, amount: 1420, grossAmount: 1455, directAmount: 580 });
  const wallet = await getWalletTransactionHistory(user, { ...query, limit: 20, groupSettlements: true });
  assert.equal(wallet.pagination.total, 7);
  assert.ok(wallet.items.every(row => row.amount > 0));
  const { completedRevenueFilter } = require('../src/services/walletHistory.service.ts');
  const adminRows = await WalletTransaction.countDocuments({
    ...completedRevenueFilter, relatedOrderId: { $in: [directOrder, paidOrder] },
  });
  assert.equal(adminRows, 2);
});
