const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { Types } = require('mongoose');

function load(file, modules = {}, globals = {}) {
  const filename = path.join(__dirname, '../src', file);
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports, Date, console, Math, Map, Set,
    require: name => name in modules ? modules[name] : name.startsWith('.') ? {} : require(name),
    ...globals,
  }, { filename });
  return exports;
}

const policy = load('utils/providerMatching.ts');
const { scoreMatchingProvider, selectMatchingBatch } = policy;
const prior = { rating: 4, reliability: 0.9 };
const input = { distanceMeters: 1000, averageRating: 4, totalFeedbacks: 0,
  completed: 0, faultCancellations: 0, serviceCompleted: 0 };
const scores = { distance: 50, rating: 80, reliability: 90, experience: 0 };
const candidate = (id, score, lastOpportunityAt = null) => ({
  providerId: id, distanceMeters: 1000, score, scores, lastOpportunityAt,
});

test('Thợ mới dùng mức trung lập, không bắt đầu từ điểm đánh giá và tin cậy bằng 0', () => {
  const result = scoreMatchingProvider(input, 5000, prior);
  assert.equal(result.scores.distance, 80);
  assert.equal(result.scores.rating, 80);
  assert.equal(result.scores.reliability, 90);
  assert.equal(result.score, 74.5);
});

test('Một đánh giá 5 sao không vượt ngay lịch sử 100 đánh giá 4,9 sao', () => {
  const fresh = scoreMatchingProvider({ ...input, averageRating: 5, totalFeedbacks: 1 }, 5000, prior);
  const experienced = scoreMatchingProvider({ ...input, averageRating: 4.9, totalFeedbacks: 100 }, 5000, prior);
  assert.ok(experienced.scores.rating > fresh.scores.rating);
});

test('Hồ sơ cũ thiếu thống kê không làm điểm NaN; khoảng cách lỗi không được ưu tiên', () => {
  const result = scoreMatchingProvider({ distanceMeters: NaN }, 5000, prior);
  assert.ok(Number.isFinite(result.score));
  assert.equal(result.scores.distance, 0);
  assert.equal(result.scores.rating, 80);
  assert.equal(result.scores.reliability, 90);
});

test('Điểm di chuyển và kinh nghiệm được chặn trong thang 0–100', () => {
  const far = scoreMatchingProvider({ ...input, distanceMeters: 10000, serviceCompleted: 5000 }, 5000, prior);
  assert.equal(far.scores.distance, 0);
  assert.equal(far.scores.experience, 100);
  assert.ok(far.score >= 0 && far.score <= 100);
  const close = scoreMatchingProvider({ ...input, distanceMeters: 0 }, 5000, prior);
  assert.equal(close.scores.distance, 100);
});

test('Hủy có lỗi giảm tin cậy; hoàn thành tốt giúp điểm phục hồi', () => {
  const fault = scoreMatchingProvider({ ...input, faultCancellations: 5 }, 5000, prior);
  const recovered = scoreMatchingProvider({ ...input, completed: 20, faultCancellations: 5 }, 5000, prior);
  assert.ok(fault.scores.reliability < 90);
  assert.ok(recovered.scores.reliability > fault.scores.reliability);
});

test('Ba suất lần lượt chọn chất lượng, người chờ cơ hội và trọng số, không trùng thợ', () => {
  const people = [candidate('A', 95, new Date(100)), candidate('B', 90, new Date(90)),
    candidate('C', 20, new Date(1)), candidate('D', 5, new Date(80))];
  const result = selectMatchingBatch(people, 3, () => 0);
  assert.deepEqual(Array.from(result, item => item.providerId), ['A', 'C', 'D']);
  assert.deepEqual(Array.from(result, item => item.matchingSelection.reason), ['quality', 'opportunity', 'weighted']);
  assert.equal(new Set(result.map(item => item.providerId)).size, 3);
  assert.equal(people[0].matchingSelection, undefined);
  assert.equal(result[0].matchingSelection.version, 'HANDIGO_MATCHING_V1');
});

test('Người chưa từng có đề nghị hợp lệ được ưu tiên và tiến lượt sau khi đã có cơ hội', () => {
  const people = [candidate('A', 99, new Date(100)), candidate('B', 10), candidate('C', 20, new Date(5))];
  assert.equal(selectMatchingBatch(people, 2)[1].providerId, 'B');
  people[1].lastOpportunityAt = new Date(200);
  assert.equal(selectMatchingBatch(people, 2)[1].providerId, 'C');
});

test('Suất trọng số cho điểm thấp xác suất dương, điểm cao vẫn có lợi thế', () => {
  let state = 42;
  const random = () => { state = (1664525 * state + 1013904223) >>> 0; return state / 2 ** 32; };
  const people = [candidate('quality', 100, new Date(2)), candidate('fair', 20),
    candidate('high', 90, new Date(2)), candidate('low', 0, new Date(2))];
  let high = 0, low = 0;
  for (let i = 0; i < 10000; i++) {
    const id = selectMatchingBatch(people, 3, random)[2].providerId;
    if (id === 'high') high++;
    if (id === 'low') low++;
  }
  assert.ok(low > 1000);
  assert.ok(high > low * 3);
});

test('Thiếu người, giới hạn nhỏ và dữ liệu trùng không tạo thêm ứng viên', () => {
  const people = [candidate('A', 100), candidate('A', 100), candidate('B', 20)];
  assert.equal(selectMatchingBatch(people, 3).length, 2);
  assert.equal(selectMatchingBatch(people, 1).length, 1);
  assert.equal(selectMatchingBatch(people, 0).length, 0);
  assert.equal(selectMatchingBatch([], 3).length, 0);
});

function rankingSetup() {
  const people = Array.from({ length: 4 }, (_, i) => ({
    providerId: new Types.ObjectId(), userId: new Types.ObjectId(), distanceMeters: 100 + i * 10,
    averageRating: 4, totalFeedbacks: 10, totalCompletedOrders: 20,
  }));
  const cancelledOrder = new Types.ObjectId();
  const confirmedOrder = new Types.ObjectId();
  const captured = {};
  let orderReads = 0;
  const service = load('services/providerMatching.service.ts', {
    mongoose: { Types }, '../utils/providerMatching': policy,
    '../models/provider.model': { Provider: { aggregate: async pipeline => {
      captured.rating = pipeline; return [{ total: 10, ratingSum: 40 }];
    } } },
    '../models/order.model': { Order: { aggregate: async pipeline => {
      if (++orderReads === 1) { captured.completion = pipeline; return people.map(item => ({
        _id: item.providerId, completed: 10, serviceCompleted: 5,
      })); }
      captured.cancellation = pipeline;
      return [{ _id: people[0].providerId, orders: [cancelledOrder, confirmedOrder] }];
    } } },
    '../models/violation.model': { Violation: { aggregate: async pipeline => {
      captured.violation = pipeline;
      return [{ _id: people[0].userId, orders: [confirmedOrder] }];
    } } },
    '../models/orderAssignment.model': { OrderAssignment: { aggregate: async pipeline => {
      captured.opportunity = pipeline;
      return people.map((item, i) => ({ _id: item.providerId, lastOpportunityAt: new Date(i + 1) }));
    } } },
  });
  return { people, captured, run: () => service.selectDispatchProviders(people, String(new Types.ObjectId()), 5000, 4) };
}

test('Thống kê chỉ phạt lần hủy có vi phạm của đúng thợ và đúng đơn', async () => {
  const runtime = rankingSetup();
  const result = await runtime.run();
  const subject = result.find(item => String(item.providerId) === String(runtime.people[0].providerId));
  const actual = subject.matchingSelection.scores.reliability;
  const expected = (10 + 10 * (40 / 41)) / 21 * 100;
  assert.ok(Math.abs(actual - expected) < 1e-9);
  assert.equal(runtime.captured.violation[0].$match.isDeleted, false);
  assert.equal(runtime.captured.violation[0].$match.violationType, 'provider_cancellation');
  assert.ok(runtime.captured.violation[0].$match.appliedAt.$gte instanceof Date);
  assert.equal(runtime.captured.violation[0].$match.userId.$in.length, 4);
  assert.equal(runtime.captured.cancellation[0].$match.$or[0]['cancellation.cancelledByRole'], 'provider');
  assert.equal(runtime.captured.completion[0].$match.status, 'completed');
  assert.equal(subject.totalFeedbacks, undefined);
  assert.equal(subject.completed, undefined);
  assert.equal(subject.score, undefined);
});

test('Thua nhận đơn và hết hạn không tham gia điểm tin cậy; cơ hội bị đóng nhanh có ngưỡng riêng', async () => {
  const runtime = rankingSetup();
  await runtime.run();
  const match = runtime.captured.opportunity[0].$match;
  assert.equal(match.isDeleted, false);
  assert.ok(match.$or[0].status.$in.includes('timeout'));
  assert.equal(match.$or[1].$expr.$gte[1], 5000);
  assert.equal(match.$or[1].$expr.$gte[0].$subtract[0].$ifNull[0], '$respondedAt');
  assert.equal(runtime.captured.cancellation[0].$match.status, undefined);
});

function matchingSetup() {
  const people = Array.from({ length: 4 }, (_, i) => ({
    _id: new Types.ObjectId(), userId: new Types.ObjectId(), averageRating: 4,
    totalFeedbacks: 10, totalCompletedOrders: 20, index: i,
  }));
  const locations = people.map((item, i) => ({ userId: item.userId,
    coordinates: { coordinates: [106 + i * 0.001, 10] } }));
  let rankingCalls = 0, pool;
  const service = load('services/matching.service.ts', {
    mongoose: { Types },
    '../models/provider.model': { Provider: { find: () => ({ lean: async () => people }) } },
    '../models/location.model': { Location: { find: () => ({ lean: async () => locations }) } },
    './systemConfig.service': { getNumberConfigValue: async () => 10, getBookingPolicy: async () => ({}) },
    './providerWalletEligibility.service': { getEligibleProviderUserIds: async () => people.map(item => item.userId) },
    './providerSchedule.service': { getAvailableProviderIds: async () => new Set(people.slice(0, 3).map(item => String(item._id))) },
    '../utils/logger': { createLogger: () => ({ info() {} }) },
    '../sockets/socketServer': { getOnlineUserIds: async () => people.map(item => String(item.userId)) },
    '../utils/bookingPolicy': { calculateDuration: () => 60 },
    './providerMatching.service': { selectDispatchProviders: async (items, _service, _radius, limit) => {
      rankingCalls++; pool = items; return items.slice(-limit);
    } },
  });
  const options = { serviceId: String(new Types.ObjectId()), latitude: 10, longitude: 106,
    province: '', ward: '', limit: 2, scheduleIntervals: [] };
  return { people, options, run: extra => service.MatchingService.findNearestProviders({ ...options, ...extra }),
    calls: () => rankingCalls, pool: () => pool };
}

test('Danh sách thông thường giữ thứ tự khoảng cách và không gọi chấm điểm', async () => {
  const runtime = matchingSetup();
  const result = await runtime.run({});
  assert.deepEqual(Array.from(result, item => String(item.providerId)), runtime.people.slice(0, 2).map(item => String(item._id)));
  assert.equal(runtime.calls(), 0);
  assert.equal(result[0].totalFeedbacks, undefined);
});

test('Điều phối chấm toàn bộ thợ đủ điều kiện trước khi lấy nhóm, loại thợ trùng lịch', async () => {
  const runtime = matchingSetup();
  const result = await runtime.run({ dispatchSelection: true });
  assert.equal(runtime.calls(), 1);
  assert.equal(runtime.pool().length, 3);
  assert.equal(result.length, 2);
  assert.equal(String(result[0].providerId), String(runtime.people[1]._id));
});

test('Khách chọn đích danh không dùng lựa chọn ngẫu nhiên dù có cờ điều phối', async () => {
  const runtime = matchingSetup();
  await runtime.run({ dispatchSelection: true, onlyProviderId: runtime.people[0]._id });
  assert.equal(runtime.calls(), 0);
});

test('Điều phối bật chọn nhóm mới, gửi ba đề nghị và lưu điểm từng suất', async () => {
  const created = [], events = [];
  const people = ['A', 'B', 'C'].map((_, i) => ({ providerId: new Types.ObjectId(), userId: new Types.ObjectId(),
    matchingSelection: { version: 'HANDIGO_MATCHING_V1', reason: ['quality', 'opportunity', 'weighted'][i], score: 80, scores } }));
  const order = { _id: new Types.ObjectId(), status: 'created', readyForMatching: true,
    matchingSearch: { expiresAt: new Date(Date.now() + 120000) } };
  let matchingOptions;
  const query = value => ({ select() { return this; }, lean: async () => value, then: resolve => Promise.resolve(value).then(resolve) });
  const service = load('services/dispatch.service.ts', {
    mongoose: { Types },
    '../models/order.model': { Order: { findById: () => query(order) } },
    '../models/orderAssignment.model': { OrderAssignment: {
      exists: async () => false, findOneAndUpdate: async () => null,
      create: async data => { const saved = { ...data, _id: new Types.ObjectId() }; created.push(saved); return saved; },
    } },
    './systemConfig.service': { getNumberConfigValue: async (_, fallback) => fallback },
    './matching.service': { MatchingService: { findNearestProviders: async options => { matchingOptions = options; return people; } } },
    '../utils/matchingSearch': { getProviderResponseTimeoutSeconds: value => value,
      getMatchingSearchStage: search => ({ expired: false, radiusKm: 5, deadline: search.expiresAt }) },
    '../utils/logger': { createLogger: () => ({ info() {}, error() {} }) },
    './assignmentRealtime.service': { getAssignmentRealtimePayload: async () => ({}) },
    '../sockets/socketServer': { emitToUser: (userId, event) => events.push({ userId, event }) },
  }, { setTimeout: () => ({ unref() {} }), clearTimeout() {} });
  await service.DispatchService.dispatchOrder(String(order._id), { serviceId: String(new Types.ObjectId()), province: '', ward: '' });
  assert.equal(matchingOptions.dispatchSelection, true);
  assert.equal(matchingOptions.limit, 3);
  assert.equal(matchingOptions.requireOnline, true);
  assert.equal(created.length, 3);
  assert.deepEqual(created.map(item => item.matchingSelection.reason), ['quality', 'opportunity', 'weighted']);
  assert.ok(events.every(item => item.event === 'assignment:new'));
});

test('Thông tin chấm điểm được ẩn mặc định và tương thích đề nghị cũ', async () => {
  const { OrderAssignment } = load('models/orderAssignment.model.ts', {
    './common': load('models/common.ts'),
  });
  assert.equal(OrderAssignment.schema.path('matchingSelection').options.select, false);
  const assignment = new OrderAssignment({ orderId: new Types.ObjectId(), providerId: new Types.ObjectId(),
    responseDeadline: new Date(Date.now() + 60000) });
  await assignment.validate();
  assignment.matchingSelection = { version: 'HANDIGO_MATCHING_V1', reason: 'quality', score: 80, scores };
  await assignment.validate();
  assignment.matchingSelection.score = 101;
  await assert.rejects(assignment.validate());
});
