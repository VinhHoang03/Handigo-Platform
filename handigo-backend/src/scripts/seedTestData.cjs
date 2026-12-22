const { createHash } = require('node:crypto');
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const { isTestDatabase } = require('./checkTestDatabase.cjs');
const User = require('../models/user.model').default;
const { Provider } = require('../models/provider.model');
const { Wallet } = require('../models/wallet.model');
const { Service } = require('../models/service.model');
const { Category } = require('../models/category.model');
const { Order } = require('../models/order.model');
const { OrderStatus } = require('../models/orderStatus.model');

function fixtures(passwordHash) {
  const rows = [];
  function add(Model, key, fields, identity) {
    const id = createHash('sha256').update('handigo-e2e-v1:' + key).digest('hex').slice(0, 24);
    const row = new Model({ _id: id, ...fields });
    rows.push({ Model, row, identity });
    return row._id;
  }

  function account(role, fullName) {
    const email = role.toLowerCase() + '@handigo-test.invalid';
    const userId = add(User, role, {
      email, fullName, role, passwordHash, status: 'active', isEmailVerified: true,
      ...(role === 'PROVIDER' && {
        registrationIntent: 'PROVIDER', providerOnboardingStatus: 'APPROVED', providerOnboardingStep: 3,
      }),
    }, { email, role });
    add(Wallet, 'wallet-' + role, { userId, balance: 0 }, { userId });
    return userId;
  }

  const customerId = account('CUSTOMER', 'Khách Kiểm Thử');
  const userId = account('PROVIDER', 'Thợ Kiểm Thử');
  account('ADMIN', 'Quản Trị Kiểm Thử');
  const categoryId = add(Category, 'category', {
    name: 'Vệ sinh nhà cửa mẫu', slug: 'e2e-ve-sinh',
  }, { slug: 'e2e-ve-sinh' });
  const serviceId = add(Service, 'service', {
    categoryId, name: 'Vệ sinh phòng mẫu', slug: 'e2e-ve-sinh-phong',
    serviceType: 'fixed_price', fixedPrice: 150000,
  }, { categoryId, slug: 'e2e-ve-sinh-phong' });
  const providerId = add(Provider, 'profile', {
    userId, verified: true, experienceYears: 3, serviceIds: [serviceId],
    description: 'Hồ sơ giả lập cho dịch vụ vệ sinh phòng kiểm thử.',
    availabilityStatus: 'offline', totalCompletedOrders: 1,
  }, { userId });

  for (const cancelled of [false, true]) {
    const statuses = cancelled ? ['created', 'cancelled'] : ['created', 'accepted', 'in_progress', 'completed'];
    const status = statuses.at(-1);
    const orderCode = 'ORD-E2E-' + status.toUpperCase();
    const now = Date.now();
    const orderId = add(Order, status, {
      orderCode, customerId, serviceId, providerId: cancelled ? null : providerId,
      addressSnapshot: {
        recipientName: 'Khách Kiểm Thử', fullAddress: 'Địa chỉ giả lập, không đến phục vụ',
        province: 'Thành phố Đà Nẵng', ward: 'Phường Hải Châu',
      },
      orderType: 'scheduled', scheduledAt: new Date(now - 3600000), bookingStatus: 'confirmed',
      status, statusVersion: statuses.length, readyForMatching: false,
      paymentMethod: 'cash', paymentStatus: cancelled ? 'unpaid' : 'paid',
      problemDescription: 'Đơn vệ sinh phòng giả lập dùng cho kiểm thử.',
      pricing: {
        bookingAmount: 150000, platformCommissionRate: 0, platformCommissionAmount: 0,
        providerEarningAmount: cancelled ? 0 : 150000, promotionDiscountAmount: 0,
        voucherDiscountAmount: 0, totalPaidAmount: cancelled ? 0 : 150000,
      },
      createdAt: new Date(now - 7200000),
      ...(cancelled ? { cancellation: {
        cancelledBy: customerId, cancelledByRole: 'customer', reason: 'Hủy đơn mẫu', cancelledAt: new Date(now),
      } } : { completionNote: 'Hoàn thành đơn mẫu' }),
    }, { orderCode, customerId });
    statuses.forEach((step, index) => {
      const statusVersion = index + 1;
      add(OrderStatus, status + '-' + step, {
        orderId, status: step, previousStatus: statuses[index - 1] || null, statusVersion,
        changedByRole: 'system', createdAt: new Date(now - (statuses.length - statusVersion) * 2400000),
      }, { orderId, statusVersion });
    });
  }
  return rows;
}

async function seedTestData(password) {
  if (process.env.NODE_ENV !== 'test' || !isTestDatabase(mongoose.connection.name)) {
    throw new Error('Chỉ tạo dữ liệu trong database kiểm thử.');
  }
  const rows = fixtures(await bcrypt.hash(password, 10));
  await Promise.all(rows.map(({ row }) => row.validate()));
  await Promise.all([...new Set(rows.map(({ Model }) => Model))].map(Model => Model.init()));

  return mongoose.connection.transaction(async session => {
    let inserted = 0;
    for (const { Model, row, identity } of rows) {
      const existing = await Model.findOne({ _id: row._id, ...identity }).session(session);
      if (existing) {
        if (Model === User && !await bcrypt.compare(password, existing.passwordHash)) {
          throw Object.assign(new Error('Mật khẩu mẫu khác lần tạo trước.'), { code: 'SEED_PASSWORD_MISMATCH' });
        }
        continue;
      }
      // Lịch sử mẫu đã có đủ các bước, tránh hook save tự tạo lại trạng thái đầu tiên.
      await Model.insertMany([row.toObject()], { session });
      inserted++;
    }
    return inserted;
  });
}

module.exports = { seedTestData };
