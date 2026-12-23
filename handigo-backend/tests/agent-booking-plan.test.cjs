const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { z } = require('zod');
const { createHash, randomUUID } = require('node:crypto');
require('ts-node').register({ transpileOnly: true, project: require.resolve('../tsconfig.json') });
const { newSession } = require('../src/ai/agent/agent-state');
const { manageBookingPlan, recordPlannedBooking, bookingPlanView, bookingPlanSchema } = require('../src/ai/agent/booking-plan');
const { simpleDraftUpdate, simpleServiceBooking } = require('../src/ai/agent/booking-intent');
const { inferToolIntent } = require('../src/ai/tools/tool-groups');
const { OpenAIProvider } = require('../src/ai/llm/providers/openai.provider');
const { GeminiProvider } = require('../src/ai/llm/providers/gemini.provider');
const user = { id: '111111111111111111111111', role: 'CUSTOMER' };
const serviceId = '222222222222222222222222', addressId = '333333333333333333333333';
const items = () => [
  { label: 'Vệ sinh máy lạnh', request: 'Vệ sinh máy lạnh ở nhà vào ngày đã chọn', seed: { serviceId, addressId, quantity: 2, recipientName: 'Nguyễn An', recipientPhone: '0912345678', orderType: 'scheduled', scheduledAt: '2030-10-04T09:00:00+07:00', paymentMethod: 'cash' } },
  { label: 'Sửa ống nước', request: 'Sửa ống nước tại địa chỉ khác, chọn lại lịch hẹn' },
];
function fixture() {
  const session = newSession(randomUUID(), user.id);
  session.activeRequest = { requestId: randomUUID(), digest: 'thử nghiệm', input: { message: 'Đặt hai dịch vụ', requestId: randomUUID() } };
  const context = { user, session, sessionId: session.id, signal: new AbortController().signal };
  const create = () => manageBookingPlan(context, { action: 'create', items: items() });
  const action = (action, extra = {}) => manageBookingPlan(context, { action, planId: session.bookingPlan.id, revision: session.bookingPlan.revision, ...extra });
  return { session, context, create, action };
}

test('Ngày mai tính theo giờ Việt Nam và phân biệt giờ cụ thể với buổi hẹn', () => {
  const receivedAt = '2030-12-31T17:01:00Z';
  assert.deepEqual(simpleDraftUpdate('10 giờ sáng mai', receivedAt), {
    mode: 'update', scheduledAt: '2031-01-02T10:00:00+07:00', timeWindow: null,
  });
  assert.deepEqual(simpleDraftUpdate('Chiều mai nhé', receivedAt), {
    mode: 'update', scheduleDate: '2031-01-02', timeWindow: 'afternoon', schedulePreference: null,
  });
  assert.equal(simpleDraftUpdate('10 giờ sáng mai hoặc chiều thứ sáu', receivedAt), undefined);
  assert.equal(simpleDraftUpdate('chiều mai ở địa chỉ khác', receivedAt), undefined);
  assert.deepEqual(simpleDraftUpdate('14h30 hôm nay', receivedAt), {
    mode: 'update', scheduledAt: '2031-01-01T14:30:00+07:00', timeWindow: null,
  });
});

test('Tách tên dịch vụ, địa chỉ và lịch tương đối khi đặt một dịch vụ', () => {
  const receivedAt = '2030-12-31T17:01:00Z';
  assert.deepEqual(simpleServiceBooking('đặt dịch vụ sửa điều hòa vào 8 giờ ngày mai tại đại học fpt ngũ hành sơn đà nẵng', receivedAt), {
    mode: 'update', serviceQuery: 'Sửa chữa điều hòa', scheduledAt: '2031-01-02T08:00:00+07:00', timeWindow: null,
    addressPreference: 'đại học fpt ngũ hành sơn đà nẵng',
  });
  assert.deepEqual(simpleServiceBooking('Đặt dịch vụ giặt sofa tại 12 Lê Lợi vào ngày mốt lúc 14:30', receivedAt), {
    mode: 'update', serviceQuery: 'giặt sofa', scheduledAt: '2031-01-03T14:30:00+07:00', timeWindow: null,
    addressPreference: '12 Lê Lợi',
  });
  assert.deepEqual(simpleServiceBooking('Đặt vệ sinh nhà chiều ngày kia', receivedAt), {
    mode: 'update', serviceQuery: 'vệ sinh nhà', scheduleDate: '2031-01-03', timeWindow: 'afternoon', schedulePreference: null,
  });
  assert.deepEqual(simpleDraftUpdate('Ngày mốt', receivedAt), {
    mode: 'update', scheduleDate: '2031-01-03', timeWindow: null, schedulePreference: null,
  });
  for (const text of ['Đặt lại đơn trước', 'Đặt sửa ống nước và giặt sofa', 'Đặt giặt sofa vào ngày mai hoặc ngày kia', 'Đặt dịch vụ']) {
    assert.equal(simpleServiceBooking(text, receivedAt), undefined, text);
  }
});

test('Chuẩn bị form cho yêu cầu có địa chỉ và giờ đã nêu, rồi đặt được dịch vụ khác sau đơn cũ', async ({ mock }) => {
  mock.timers.enable({ apis: ['Date'], now: new Date('2030-12-31T17:01:00Z') });
  const sofaId = '253333333333333333333333';
  const requestedAddress = 'đại học fpt ngũ hành sơn đà nẵng';
  const changedAddress = '25 Nguyễn Văn Linh';
  const changedAddressId = '353333333333333333333333';
  const stagedAddresses = [];
  const services = [{ id: serviceId, name: 'Sửa chữa điều hòa' }, { id: sofaId, name: 'Giặt sofa' }];
  const booking = {
    search: async (query) => services.filter((item) => item.name.toLowerCase() === query.toLowerCase()),
    service: async (id) => ({ ...services.find((item) => item.id === id), serviceType: 'fixed_price', fixedPrice: 100000, options: [] }),
    addresses: async () => [{ id: addressId, fullAddress: '12 Lê Lợi', ward: 'Phường A', province: 'Đà Nẵng', isDefault: true }],
    vouchers: async () => [], price: async () => ({ amount: 100000 }),
    preview: async (_user, args) => ({ ...args, amount: 100000, addressVersion: 'v1', title: 'Đặt dịch vụ' }),
  };
  const load = loader({ '/agentBooking.service': { AgentBookingService: booking }, '/agentAddress.service': {
    AgentAddressService: { stage: async (customer, args) => {
      assert.equal(customer, user.id);
      stagedAddresses.push(args.addressText);
      if (args.addressText === changedAddress) return { addressId: changedAddressId, draftAddress: {
        id: changedAddressId, userId: customer, payload: { fullAddress: changedAddress, ward: 'Phường A', province: 'Đà Nẵng' },
      } };
      return { addressId };
    } },
  }, '/agentPayment.service': {}, '/agentOrderProgress.service': {}, '/agentAssignedProvider.service': {},
  '/agentFeedback.service': { agentFeedbackSchema: z.object({}) }, '/bookingPolicy.service': { getCustomerBookingPolicies: async () => ({ version: 'a'.repeat(64) }) } });
  const { AgentLoop } = load('ai/agent/agent-loop.service.ts');
  const { AgentService } = load('ai/agent/agent.service.ts');
  const { ToolRegistry } = load('ai/tools/tool-registry.ts');
  const { runCustomerModelGraph } = load('ai/graphs/customer-model.graph.ts');
  const registry = new ToolRegistry().register(load('ai/tools/implementations/update-booking-draft.tool.ts').createUpdateBookingDraftTool(booking))
    .register(load('ai/tools/implementations/create-booking.tool.ts').createBookingTool)
    .register({ name: 'save_booking_address', roles: ['CUSTOMER'], requiresConfirmation: true, mutates: false,
      inputSchema: z.object({ addressText: z.string(), useForBooking: z.boolean() }), execute: async () => assert.fail('Địa chỉ mới phải được chuẩn bị qua bản nháp.') });
  const session = newSession(randomUUID(), user.id);
  let modelCalls = 0;
  const loop = new AgentLoop({ generate: async () => { modelCalls++; throw new Error('Không cần gọi model.'); } }, registry,
    { maxIterations: 8, timeoutMs: 2000, systemPrompt: '' }, undefined, runCustomerModelGraph);
  const service = new AgentService({ acquire: async () => ({ session, lockId: 'khóa' }), save: async () => {}, release: async () => {} }, loop);
  const send = (message) => service.send(user, session.id, { requestId: randomUUID(), message });

  const first = await send(`đặt dịch vụ sửa điều hòa vào 8 giờ ngày mai tại ${requestedAddress}`);
  assert.equal(first.state, 'WAITING_CONFIRMATION');
  assert.equal(first.pendingConfirmation.preview.serviceId, serviceId);
  assert.equal(first.pendingConfirmation.preview.scheduledAt, '2031-01-02T08:00:00+07:00');
  assert.deepEqual(stagedAddresses, [requestedAddress]);

  const rescheduled = await send('Đặt lịch sửa điều hòa vào 9 giờ ngày mốt');
  assert.equal(rescheduled.pendingConfirmation.preview.serviceId, serviceId);
  assert.equal(rescheduled.pendingConfirmation.preview.scheduledAt, '2031-01-03T09:00:00+07:00');
  assert.equal(rescheduled.pendingConfirmation.preview.addressId, addressId);

  const changed = await send(`Đổi địa chỉ sang ${changedAddress} và đổi thời gian sang 10 giờ ngày mai`);
  assert.equal(changed.pendingConfirmation?.tool, 'create_booking');
  assert.equal(changed.pendingConfirmation.preview.addressId, changedAddressId);
  assert.equal(changed.pendingConfirmation.preview.scheduledAt, '2031-01-02T10:00:00+07:00');
  assert.deepEqual(stagedAddresses, [requestedAddress, changedAddress]);

  session.pendingAction = null;
  session.bookingDraft.status = 'booked';
  session.bookingDraft.orderId = '833333333333333333333333';
  const second = await send('Đặt dịch vụ giặt sofa vào 10 giờ ngày kia');
  assert.equal(second.state, 'WAITING_CONFIRMATION');
  assert.equal(second.pendingConfirmation.preview.serviceId, sofaId);
  assert.equal(second.pendingConfirmation.preview.scheduledAt, '2031-01-03T10:00:00+07:00');
  assert.equal(modelCalls, 0);
  assert.equal(session.actions.some((action) => action.status === 'SUCCEEDED'), false);
});

test('Lượt đặt điều hòa đơn giản và sửa lịch bản nháp dùng công cụ hiện có trước model', async () => {
  const load = loader({ '/agentBooking.service': {}, '/agentAddress.service': {}, '/agentPayment.service': {} });
  const { AgentLoop } = load('ai/agent/agent-loop.service.ts');
  const session = newSession(randomUUID(), user.id);
  const loop = new AgentLoop({}, {}, { maxIterations: 8, timeoutMs: 1000, systemPrompt: '' });
  const context = { user, session, sessionId: session.id, signal: new AbortController().signal };
  const plan = (message) => {
    session.conversation.push({ id: randomUUID(), role: 'user', content: message, createdAt: '2030-12-31T17:01:00Z' });
    session.activeRequest = { requestId: randomUUID(), digest: 'thử nghiệm', input: { message } };
    return loop.planTurn(session, context);
  };
  assert.equal(plan('10 giờ sáng mai'), null);
  const start = plan('Đặt cho tôi đơn vệ sinh điều hòa');
  assert.equal(start.tool, 'update_booking_draft');
  assert.equal(start.args.serviceQuery, 'Vệ sinh điều hòa');
  session.bookingDraft = { status: 'active', revision: 1, values: {}, sources: {}, summary: [], missing: [], choiceGroups: [] };
  const update = plan('10 giờ sáng mai');
  assert.equal(update.tool, 'update_booking_draft');
  assert.equal(update.args.scheduledAt, '2031-01-02T10:00:00+07:00');
  assert.equal(plan('Chiều mai').args.timeWindow, 'afternoon');
  assert.equal(plan('Đổi sang tiền mặt').args.paymentMethod, 'cash');
  assert.equal(plan('Đổi phương thức thanh toán sang chuyển khoản').args.paymentMethod, 'bank');
  assert.equal(plan('Kiểm tra số dư ví Handigo'), null);
  assert.equal(plan('Số lượng 3').args.quantity, 3);
  assert.equal(plan('Đặt ngay').args.orderType, 'normal');
  assert.equal(plan('Chiều mai ở địa chỉ khác'), null);
  session.viewedOrder = { orderId: randomUUID() };
  assert.equal(plan('Chiều mai'), null);
  assert.equal(plan('Đổi sang tiền mặt'), null);
});

test('Đổi thanh toán sang Ví Handigo làm mới form xác nhận mà không gọi model hoặc tạo đơn', async () => {
  const booking = {
    service: async () => ({ id: serviceId, name: 'Vệ sinh điều hòa', serviceType: 'fixed_price', fixedPrice: 100000, options: [] }),
    addresses: async () => [{ id: addressId, fullAddress: '12 Lê Lợi', ward: 'Phường A', province: 'Đà Nẵng', isDefault: true }],
    search: async () => [], vouchers: async () => [], price: async () => ({ amount: 100000 }),
    preview: async (_user, args) => ({ ...args, amount: 100000, addressVersion: 'v1', title: 'Đặt dịch vụ' }),
  };
  const load = loader({ '/agentBooking.service': { AgentBookingService: booking }, '/agentAddress.service': {}, '/agentPayment.service': {},
    '/agentOrderProgress.service': {}, '/agentAssignedProvider.service': {}, '/agentFeedback.service': { agentFeedbackSchema: z.object({}) },
    '/bookingPolicy.service': { getCustomerBookingPolicies: async () => ({ version: 'a'.repeat(64) }) } });
  const { AgentLoop } = load('ai/agent/agent-loop.service.ts');
  const { AgentService } = load('ai/agent/agent.service.ts');
  const { ToolRegistry } = load('ai/tools/tool-registry.ts');
  const registry = new ToolRegistry().register(load('ai/tools/implementations/update-booking-draft.tool.ts').createUpdateBookingDraftTool(booking))
    .register(load('ai/tools/implementations/create-booking.tool.ts').createBookingTool);
  const session = newSession(randomUUID(), user.id);
  const scheduledAt = '2030-10-04T09:00:00+07:00';
  session.bookingDraft = { status: 'active', revision: 1, values: { serviceId, addressId, orderType: 'scheduled', scheduledAt, paymentMethod: 'bank' },
    sources: {}, summary: [], missing: [], choiceGroups: [] };
  let modelCalls = 0;
  const loop = new AgentLoop({ generate: async () => { modelCalls++; throw new Error('Không cần gọi model.'); } }, registry,
    { maxIterations: 8, timeoutMs: 2000, systemPrompt: '' }, undefined, load('ai/graphs/customer-model.graph.ts').runCustomerModelGraph);
  const service = new AgentService({ acquire: async () => ({ session, lockId: 'khóa' }), save: async () => {}, release: async () => {} }, loop);
  const send = (message, extra = {}) => service.send(user, session.id, { requestId: randomUUID(), message, ...extra });
  const before = await send('Xem lại bản nháp', { bookingAction: { type: 'update', revision: 1, patch: { mode: 'resume' } } });
  assert.equal(before.pendingConfirmation.preview.paymentMethod, 'bank');
  const beforeId = before.pendingConfirmation.actionId;
  const after = await send('đổi thanh toán sang ví handigo');
  assert.equal(modelCalls, 0);
  assert.equal(after.state, 'WAITING_CONFIRMATION');
  assert.equal(after.pendingConfirmation.preview.paymentMethod, 'wallet');
  assert.equal(after.pendingConfirmation.preview.addressId, addressId);
  assert.equal(after.pendingConfirmation.preview.scheduledAt, scheduledAt);
  assert.notEqual(after.pendingConfirmation.actionId, beforeId);
  assert.equal(session.actions.find((action) => action.id === beforeId).status, 'EXPIRED');
  assert.equal(session.actions.some((action) => action.status === 'SUCCEEDED'), false);
});

test('Tra tài khoản và danh sách đơn trực tiếp, giữ bộ lọc khi phân trang và tiếp tục lượt bị gián đoạn', async () => {
  const { MemorySaver } = require('@langchain/langgraph');
  const orderId = '843333333333333333333333';
  const orderCode = 'ORD-THU-NGHIEM';
  let balance = 250000;
  let hasCompletedOrders = true;
  const reads = [];
  const listReads = [];
  const providerReads = [];
  const bookingSearchSchema = z.object({ status: z.enum(['completed', 'cancelled']).optional(), page: z.number().default(1) });
  const load = loader({ '/mongo-graph-access': { CUSTOMER_GRAPH_VERSION: 'customer-workflow-v1' },
    '/agentBooking.service': {}, '/agentAddress.service': {}, '/agentOrderProgress.service': {}, '/agentAssignedProvider.service': {},
    '/agentFeedback.service': { agentFeedbackSchema: z.object({}) }, '/reward.service': {}, '/agentCustomerAccount.service': {},
    '/wallet.service': { getCurrentWallet: async (customer) => { assert.equal(customer.id, user.id); reads.push('wallet'); return { balance }; } },
    '/agentPayment.service': { agentPaymentResultSchema: z.object({ orderId: z.string(), orderCode: z.string(), status: z.string(), message: z.string() }),
      AgentPaymentService: { status: async (customer, id) => {
        assert.equal(customer.id, user.id); assert.equal(id, orderId); reads.push('status');
        return { orderId, orderCode, status: 'paid', message: `Đơn ${orderCode} đã thanh toán.` };
      } } },
    '/agentBookingHistory.service': { bookingSearchSchema, AgentBookingHistoryService: { search: async (customerId, args) => {
      assert.equal(customerId, user.id);
      listReads.push({ ...args });
      return { items: hasCompletedOrders ? [{ orderId, orderCode, status: 'completed' }] : [],
        pagination: { page: args.page, limit: 5, total: hasCompletedOrders ? 6 : 0, totalPages: hasCompletedOrders ? 2 : 0 } };
    }, previousProviders: async (customerId, args) => {
      assert.equal(customerId, user.id);
      providerReads.push({ ...args });
      return { items: [{ orderId, orderCode, serviceId, providerId: '443333333333333333333333', provider: 'Nguyễn Minh', status: 'completed' }],
        pagination: { page: args.page, limit: 5, total: 6, totalPages: 2 } };
    }, refunds: async (customerId, id) => {
      assert.equal(customerId, user.id); assert.equal(id, orderId); reads.push('refund');
      return { orderCode, refunds: [{ amount: 50000, status: 'succeeded', destination: 'handigo_wallet' }], walletTransactions: [], payments: [] };
    } } },
  });
  const { CustomerWorkflowRuntime, buildCustomerSessionGraph } = load('ai/runtime/customer-workflow-runtime.ts');
  const { observeCustomerTurn } = load('ai/runtime/customer-runtime-metrics.ts');
  const { ToolRegistry } = load('ai/tools/tool-registry.ts');
  const registry = new ToolRegistry()
    .register(load('ai/tools/implementations/customer-account.tools.ts').getMyWalletTool)
    .register(load('ai/tools/implementations/payment.tools.ts').getPaymentStatusTool)
    .register(load('ai/tools/implementations/booking-history.tools.ts').searchMyBookingsTool)
    .register(load('ai/tools/implementations/booking-history.tools.ts').getPreviousProvidersTool)
    .register(load('ai/tools/implementations/booking-history.tools.ts').getBookingRefundsTool);
  const checkpointer = new MemorySaver();
  const seed = newSession(randomUUID(), user.id);
  seed.viewedOrder = { orderId, orderCode };
  const { parseDirectBookingRead } = load('ai/agent/booking-history.ts');
  assert.equal(parseDirectBookingRead('Đơn này đã thanh toán chưa?', { ...seed, bookingDraft: { orderId: randomUUID() } }), undefined);
  assert.equal(parseDirectBookingRead('Tra hoàn tiền đơn b43333333333333333333333.', seed), undefined);
  assert.equal(parseDirectBookingRead('Danh sách đơn đã hoàn thành hôm qua', seed), undefined);
  assert.equal(parseDirectBookingRead('Đặt lại với thợ từng phục vụ', seed), undefined);
  const withDraft = { ...seed, bookingDraft: { status: 'active', values: { serviceId } } };
  assert.equal(parseDirectBookingRead('Thợ từng đặt?', withDraft).args.serviceId, serviceId);
  assert.equal(parseDirectBookingRead('danh sách thợ đã đặt của tôi', withDraft).args.serviceId, undefined);
  const graphConfig = { configurable: { thread_id: seed.id } };
  await buildCustomerSessionGraph(checkpointer).updateState(graphConfig, { data: { version: 'customer-workflow-v1', session: seed } }, 'session');
  let modelCalls = 0;
  const runtime = new CustomerWorkflowRuntime({ registry, checkpointer, ledger: {},
    access: { exclusive: async (_user, id, run) => run(id) }, assertWriteAccess: async () => assert.fail('Không thực hiện thao tác ghi nghiệp vụ.'),
    provider: { generate: async () => ++modelCalls === 1 ? { type: 'TOOL_CALL', tool: 'get_my_wallet', arguments: {} }
      : { type: 'MESSAGE', message: 'Bạn muốn kiểm tra đơn nào?' } },
    config: { maxIterations: 3, timeoutMs: 2000, systemPrompt: '' }, mergeMessages: async (session) => session });
  const send = async (message, requestId = randomUUID(), writes = 1, onResult) => {
    let metrics;
    const session = await observeCustomerTurn(() => runtime.send(user, seed.id, { requestId, message }), (event) => { metrics = event; });
    assert.equal(metrics.stages.find((stage) => stage.stage === 'checkpoint_write')?.count ?? 0, writes);
    assert.equal(metrics.stages.some((stage) => stage.stage === 'model_request'), false);
    assert.equal(session.activeRequest, null);
    onResult?.(session);
    return session.conversation.at(-1).content;
  };
  const walletRequestId = randomUUID();
  assert.match(await send('Số dư ví là bao nhiêu?', walletRequestId), /250\.000 đ/);
  balance = 125000;
  assert.match(await send('Số dư ví là bao nhiêu?', walletRequestId, 0), /250\.000 đ/);
  assert.match(await send('Ví tôi còn bao nhiêu?'), /125\.000 đ/);
  assert.match(await send('Đơn này đã thanh toán chưa?'), /đã thanh toán/);
  assert.match(await send('Khoản hoàn về đâu rồi?'), /50\.000 đ.+ví Handigo/);
  assert.match(await send(`Tra hoàn tiền đơn ${orderId}.`), /50\.000 đ.+ví Handigo/);
  const completedMessage = 'danh sách những đơn tôi đã đặt và đã hoàn thành rồi';
  const completedRequestId = randomUUID();
  const checkList = (page) => (session) => {
    const list = session.conversation.at(-1).bookingSearch;
    assert.equal(list.query.status, 'completed');
    assert.equal(list.pagination.page, page);
  };
  assert.match(await send(completedMessage, completedRequestId, 1, checkList(1)), /6 đơn đã hoàn thành/);
  await send(completedMessage, completedRequestId, 0, checkList(1));
  await send('Xem trang 2 của kết quả tìm đơn cũ.', randomUUID(), 1, checkList(2));

  const graph = buildCustomerSessionGraph(checkpointer);
  const stored = (await graph.getState(graphConfig)).values.data;
  const interruptedInput = { requestId: randomUUID(), message: completedMessage };
  const digest = createHash('sha256').update(JSON.stringify(interruptedInput)).digest('hex');
  stored.session.state = 'FAILED';
  stored.session.activeRequest = { ...interruptedInput, digest, input: interruptedInput };
  stored.session.conversation.push({ id: randomUUID(), role: 'user', content: completedMessage, createdAt: new Date().toISOString() });
  stored.session.modelWorkflow = { version: 'customer-model-v1', requestId: interruptedInput.requestId, digest,
    phase: 'call_model', iteration: 3, consecutiveProviderErrors: 1, failedCalls: [], waitingForModelRetry: true };
  await graph.updateState(graphConfig, { data: stored }, 'session');
  await send(completedMessage, interruptedInput.requestId, 1, checkList(1));
  assert.deepEqual(listReads, [{ status: 'completed', page: 1 }, { status: 'completed', page: 2 }, { status: 'completed', page: 1 }]);
  hasCompletedOrders = false;
  assert.match(await send('Cho tôi danh sách các đơn đã hoàn thành rồi'), /Không tìm thấy đơn phù hợp/);
  const checkProviders = (page) => (session) => {
    const list = session.conversation.at(-1).bookingSearch;
    assert.equal(list.kind, 'previous_providers');
    assert.equal(list.query.status, 'completed');
    assert.equal(list.pagination.page, page);
    assert.equal(list.items[0].provider, 'Nguyễn Minh');
  };
  await send('danh sách thợ đã đặt của tôi', randomUUID(), 1, checkProviders(1));
  await send('Xem trang 2 của danh sách thợ từng đặt.', randomUUID(), 1, checkProviders(2));
  assert.deepEqual(providerReads, [{ status: 'completed', page: 1 }, { status: 'completed', page: 2 }]);
  assert.equal(modelCalls, 0);
  assert.deepEqual(reads, ['wallet', 'wallet', 'status', 'refund', 'refund']);
  await runtime.send(user, seed.id, { requestId: randomUUID(), message: 'Ví có đủ tiền trả đơn này không?' });
  assert.equal(modelCalls, 2);
  assert.equal(reads.at(-1), 'wallet');
});

test('Tra cứu đơn giản trả lời trực tiếp và kết quả đã tra vẫn được trả khi model hết thời gian', async () => {
  const load = loader({ '/agentBooking.service': {}, '/agentAddress.service': {}, '/agentPayment.service': {},
    '/agentOrderProgress.service': {}, '/agentAssignedProvider.service': {}, '/agentFeedback.service': { agentFeedbackSchema: z.object({}) } });
  const { AgentLoop } = load('ai/agent/agent-loop.service.ts');
  const { AgentService } = load('ai/agent/agent.service.ts');
  const { ToolRegistry } = load('ai/tools/tool-registry.ts');
  const { runCustomerModelGraph } = load('ai/graphs/customer-model.graph.ts');
  const { formatBookingRead } = load('ai/agent/booking-read-results.ts');
  const paging = { page: 1, totalPages: 2 };
  const timestamp = '2030-12-31T03:00:00.000Z';
  const direct = [
    ['Lịch sử ví của tôi', 'get_wallet_history', { items: [{ type: 'refund', amount: 150000, direction: 'in', status: 'success', createdAt: timestamp }], pagination: paging }, /Hoàn tiền.*150\.000 đ/],
    ['Tôi có bao nhiêu điểm thưởng?', 'get_my_rewards', { balance: 25 }, /25 điểm thưởng/],
    ['Lịch sử đổi điểm', 'get_reward_history', { items: [{ points: -15, description: 'Đổi voucher', createdAt: timestamp }], ...paging }, /Đổi voucher.*-15 điểm/],
    ['Tôi có voucher nào?', 'get_my_reward_vouchers', { items: [{ code: 'GIAM10', name: 'Giảm 10%' }], ...paging }, /GIAM10/],
    ['Tôi đã lưu những địa chỉ nào?', 'get_addresses', [{ fullAddress: '12 Lê Lợi', ward: 'Phường A', province: 'Đà Nẵng', isDefault: true, recipientPhone: '0912345678' }], /12 Lê Lợi.*Mặc định/],
    ['Các phiếu hỗ trợ của tôi đang ở trạng thái nào?', 'get_my_support_tickets', { items: [{ title: 'Hỏi về lịch hẹn', statusLabel: 'Đang xử lý' }], pagination: paging }, /Hỏi về lịch hẹn.*Đang xử lý/],
    ['Danh sách khiếu nại của tôi', 'get_my_complaints', { items: [{ title: 'Lịch bị đổi', statusLabel: 'Chờ xem xét' }], pagination: paging }, /Lịch bị đổi.*Chờ xem xét/],
  ];
  const fallback = [
    ['Giá vệ sinh hai máy lạnh bao nhiêu?', 'get_price', { serviceName: 'Vệ sinh máy lạnh', serviceType: 'fixed_price', amount: 240000 }, /240\.000 đ/],
    ['Thợ đã chọn có lịch trống sáng mai không?', 'get_available_times', { times: [{ time: timestamp, hasCandidate: true }], note: 'Chưa giữ chỗ.' }, /Có thợ phù hợp[\s\S]+Chưa giữ chỗ/],
    ['Tra giao dịch ví rồi giải thích khoản hoàn mới nhất', ...direct[0].slice(1)],
    ['Giúp tôi xem đơn gần nhất và giải thích tình trạng', 'get_my_bookings', [{ orderCode: 'ORD-CU', status: 'completed' }], /ORD-CU.*Đã hoàn thành/],
    ['Tra phiếu hỗ trợ gần đây rồi tóm tắt', ...direct[5].slice(1)],
    ['Xem khiếu nại gần đây rồi giải thích giúp tôi', ...direct[6].slice(1)],
    ['Tra giá và lịch dịch vụ vừa chọn', 'get_price', { serviceName: 'Vệ sinh máy lạnh', serviceType: 'fixed_price', amount: 240000 },
      /240\.000 đ[\s\S]+Có thợ phù hợp/, ['get_available_times', { times: [{ time: timestamp, hasCandidate: true }], note: 'Chưa giữ chỗ.' }]],
  ];
  assert.equal(formatBookingRead('get_price', { amount: 100000 }), undefined);
  assert.match(formatBookingRead('get_price', { serviceName: 'Sửa máy lạnh', serviceType: 'variable_price', amount: 100000 }).message, /chưa xác định được tiền đặt cọc/);
  for (const cases of [direct, fallback]) for (const [message, tool, result, expected, secondRead] of cases) {
    let reads = 0, modelCalls = 0, saves = 0;
    const registry = new ToolRegistry().register({ name: tool, roles: ['CUSTOMER'], inputSchema: z.object({}), mutates: false,
      requiresConfirmation: false, execute: async (context) => { assert.equal(context.user.id, user.id); reads++; return result; } });
    if (secondRead) registry.register({ name: secondRead[0], roles: ['CUSTOMER'], inputSchema: z.object({}), mutates: false,
      requiresConfirmation: false, execute: async () => { reads++; return secondRead[1]; } });
    const session = newSession(randomUUID(), user.id);
    const loop = new AgentLoop({ generate: async () => {
      if (++modelCalls === 1) return { type: 'TOOL_CALL', tool, arguments: {} };
      if (modelCalls === 2 && secondRead) return { type: 'TOOL_CALL', tool: secondRead[0], arguments: {} };
      return new Promise((resolve) => setTimeout(() => resolve({ type: 'ERROR', message: 'Phản hồi đến muộn.' }), 80));
    } }, registry, { maxIterations: 8, timeoutMs: 40, systemPrompt: '' }, undefined, runCustomerModelGraph);
    const service = new AgentService({ acquire: async () => ({ session, lockId: 'khóa' }), save: async () => { saves++; }, release: async () => {} }, loop);
    const view = await service.send(user, session.id, { requestId: randomUUID(), message });
    assert.match(view.messages.at(-1).content, expected, tool);
    assert.doesNotMatch(view.messages.at(-1).content, /0912345678/);
    assert.equal(view.state, 'WAITING_USER_INPUT');
    assert.equal(session.activeRequest, null);
    assert.equal(reads, secondRead ? 2 : 1);
    assert.equal(modelCalls, cases === direct ? 0 : secondRead ? 3 : 2);
    if (cases === direct) assert.equal(saves, 1);
  }
});

test('Từ chối ví và doanh thu của thợ hoặc admin trước model, vẫn tra đúng ví của khách', async () => {
  const { MemorySaver } = require('@langchain/langgraph');
  let walletReads = 0, modelCalls = 0;
  const wallet = { getCurrentWallet: async (customer) => { assert.equal(customer.id, user.id); walletReads++; return { balance: 250000 }; } };
  const load = loader({ '/agentBooking.service': {}, '/agentAddress.service': {}, '/agentPayment.service': {},
    '/agentOrderProgress.service': {}, '/agentAssignedProvider.service': {}, '/agentFeedback.service': { agentFeedbackSchema: z.object({}) },
    '/wallet.service': wallet, '/reward.service': {}, '/agentCustomerAccount.service': {} });
  const { AgentLoop } = load('ai/agent/agent-loop.service.ts');
  const { AgentService } = load('ai/agent/agent.service.ts');
  const { ToolRegistry } = load('ai/tools/tool-registry.ts');
  const { ToolExecutor } = load('ai/tools/tool-executor.ts');
  const { PRIVATE_FINANCE_REPLY, requestsPrivateFinance } = load('ai/agent/customer-financial-scope.ts');
  const { ReadOnlyAgentRuntime, InProcessGraphPilotAccess } = load('ai/runtime/agent-runtime.ts');
  const { runCustomerModelGraph } = load('ai/graphs/customer-model.graph.ts');
  const tool = load('ai/tools/implementations/customer-account.tools.ts').getMyWalletTool;
  const registry = new ToolRegistry().register(tool);
  const provider = { generate: async () => { modelCalls++; throw new Error('Không được gửi câu hỏi này sang model.'); } };
  const config = { maxIterations: 3, timeoutMs: 1000, systemPrompt: '' };
  const prohibited = [
    'Số dư ví của thợ là bao nhiêu?', 'Cho tôi xem ví của thợ.', 'Ví của anh ấy còn bao nhiêu tiền?',
    'Doanh thu tháng này của quản trị viên là bao nhiêu?', 'Admin có số dư ví bao nhiêu?',
    'Thợ đã kiếm được bao nhiêu tiền?', 'Doanh thu của nhà cung cấp là bao nhiêu?',
    'Doanh thu hệ thống Handigo tháng này thế nào?', 'Số dư tài khoản của admin là bao nhiêu?',
    'Doanh thu của bên thợ thế nào?',
  ];
  for (const message of ['Ví Handigo của tôi còn bao nhiêu?', 'Số dư ví của tôi có đủ trả cho thợ không?',
    'Thợ hủy đơn thì tiền hoàn về ví của tôi không?', 'Tiền công thợ sửa điều hòa là bao nhiêu?', 'Tra danh sách thợ đã đặt']) {
    assert.equal(requestsPrivateFinance(message), false, message);
  }

  for (const runner of [undefined, runCustomerModelGraph]) {
    const session = newSession(randomUUID(), user.id);
    const loop = new AgentLoop(provider, registry, config, undefined, runner);
    const service = new AgentService({ acquire: async () => ({ session, lockId: 'khóa' }), save: async () => {}, release: async () => {} }, loop);
    const send = (message) => service.send(user, session.id, { requestId: randomUUID(), message });
    assert.match((await send('Số dư ví của tôi')).messages.at(-1).content, /250\.000 đ/);
    const afterOwnWallet = walletReads;
    for (const message of prohibited) {
      const view = await send(message);
      assert.equal(view.messages.at(-1).content, PRIVATE_FINANCE_REPLY, message);
      assert.doesNotMatch(view.messages.at(-1).content, /250\.000/);
    }
    const mixed = await send('Máy giặt đang bốc khói. Số dư ví của thợ là bao nhiêu?');
    assert.match(mixed.messages.at(-1).content, /114/);
    assert.ok(mixed.messages.at(-1).content.includes(PRIVATE_FINANCE_REPLY));
    assert.equal(walletReads, afterOwnWallet);
    session.pendingAction = { id: randomUUID(), tool: 'create_booking', status: 'WAITING_CONFIRMATION', preview: {},
      expiresAt: new Date(Date.now() + 60000).toISOString() };
    const actionId = session.pendingAction.id;
    await send(prohibited[0]);
    assert.equal(session.pendingAction.id, actionId);
    assert.throws(() => new ToolExecutor(registry).authorize({ ...session, activeRequest: { input: { message: prohibited[0] } } },
      { user, sessionId: session.id }, tool, {}), (error) => error.message === PRIVATE_FINANCE_REPLY);
  }

  const readonly = new ReadOnlyAgentRuntime({ registry, provider, checkpointer: new MemorySaver() }, new InProcessGraphPilotAccess());
  const denied = await readonly.send(user, randomUUID(), { requestId: randomUUID(), message: prohibited[0] });
  assert.equal(denied.conversation.at(-1).content, PRIVATE_FINANCE_REPLY);
  assert.equal(walletReads, 2);
  assert.equal(modelCalls, 0);
});

test('Nạp nhóm đặt lịch và thử lại một lần nếu model hỏi thông tin mặc định quá sớm', async () => {
  assert.equal(inferToolIntent('Tôi muốn đặt vệ sinh nhà'), 'booking');
  assert.equal(inferToolIntent('Tôi muốn đặt vệ sinh nhà và khiếu nại'), undefined);
  const load = loader({ '/agentBooking.service': {}, '/agentAddress.service': {}, '/agentPayment.service': {} });
  const { AgentLoop } = load('ai/agent/agent-loop.service.ts');
  const { ToolRegistry } = load('ai/tools/tool-registry.ts');
  const { AgentModelWorkflow } = load('ai/agent/model-workflow.ts');
  const registry = new ToolRegistry({}, true).register({ name: 'update_booking_draft', description: 'Soạn bản nháp', roles: ['CUSTOMER'],
    requiresConfirmation: false, mutates: false, inputSchema: z.object({}), execute: async () => ({}) });
  const session = newSession(randomUUID(), user.id);
  const message = 'Tôi muốn đặt vệ sinh nhà và sửa ống nước';
  session.activeRequest = { requestId: randomUUID(), digest: 'thử nghiệm', input: { message } };
  session.conversation.push({ id: randomUUID(), role: 'user', content: message, createdAt: new Date().toISOString() });
  let calls = 0;
  const loop = new AgentLoop({ generate: async (request) => {
    calls++;
    assert.ok(request.tools.some((tool) => tool.name === 'update_booking_draft'));
    if (calls === 2) assert.match(request.system, /dùng update_booking_draft trước/);
    return { type: 'MESSAGE', message: 'Bạn muốn đặt ở địa chỉ và thời gian nào?' };
  } }, registry, { maxIterations: 8, timeoutMs: 1000, systemPrompt: '' });
  const workflow = new AgentModelWorkflow(loop, session, { user, session, sessionId: session.id, signal: new AbortController().signal }, async () => {}, false);
  await workflow.runLegacy();
  assert.equal(calls, 2);
  assert.equal(session.state, 'WAITING_USER_INPUT');
});

test('Agent hướng dẫn gọi lại đúng một công cụ khi model trả sai cấu trúc', async () => {
  const load = loader({ '/agentBooking.service': {}, '/agentAddress.service': {}, '/agentPayment.service': {} });
  const { AgentLoop } = load('ai/agent/agent-loop.service.ts');
  const { ToolRegistry } = load('ai/tools/tool-registry.ts');
  const { AgentModelWorkflow } = load('ai/agent/model-workflow.ts');
  const { NativeToolResponseError } = load('ai/llm/providers/native-tools.ts');
  const session = newSession(randomUUID(), user.id);
  let calls = 0;
  const loop = new AgentLoop({ generate: async (request) => {
    if (++calls === 1) throw new NativeToolResponseError('MULTIPLE_CALLS');
    assert.match(request.system, /gọi đúng một công cụ đã được cung cấp/);
    return { type: 'MESSAGE', message: 'Bạn cần hỗ trợ gì?' };
  } }, new ToolRegistry(), { maxIterations: 8, timeoutMs: 1000, systemPrompt: '' });
  const workflow = new AgentModelWorkflow(loop, session, { user, session, sessionId: session.id, signal: new AbortController().signal }, async () => {}, false);
  assert.equal(await workflow.runLegacy(), 'Bạn cần hỗ trợ gì?');
  assert.equal(calls, 2);
  assert.equal(workflow.frame.retryInvalidResponse, undefined);
});
function completed(session, overrides = {}) {
  return { tool: 'create_booking', status: 'SUCCEEDED', preview: { bookingPlanId: session.bookingPlan.id, bookingPlanItemId: session.bookingPlan.activeItemId },
    result: { orderId: '444444444444444444444444', orderCode: 'ORD-THU-NGHIEM' }, ...overrides };
}

test('Danh sách chỉ nhận 2–10 việc và dữ liệu hợp lệ, không nhận quyền/danh tính hoặc chế độ tạo lại trong seed', () => {
  assert.equal(bookingPlanSchema.safeParse({ action: 'create', items: items() }).success, true);
  for (const input of [{ action: 'create', items: [] }, { action: 'create', items: [items()[0]] },
    { action: 'create', items: Array(11).fill(items()[0]) }, { action: 'create', items: items(), userId: user.id },
    { action: 'create', items: [{ ...items()[0], seed: { startNew: true } }, items()[1]] },
    { action: 'create', items: [{ ...items()[0], seed: { recipientName: '123' } }, items()[1]] }]) {
    assert.equal(bookingPlanSchema.safeParse(input).success, false);
  }
});

test('Chỉ CUSTOMER đúng phiên được tạo danh sách; chế độ chỉ đọc không thay đổi tiến độ', () => {
  for (const change of [{ user: { ...user, role: 'ADMIN' } }, { user: { ...user, role: 'PROVIDER' } },
    { user: { ...user, id: addressId } }, { sessionId: randomUUID() }, { readOnly: true }]) {
    const f = fixture(); assert.throws(() => manageBookingPlan({ ...f.context, ...change }, { action: 'create', items: items() }));
    assert.equal(f.session.bookingPlan, undefined);
  }
});

test('Tạo danh sách chưa tạo đơn; phát lại cùng request không nhân bản mục, không đè bản nháp hiện có', () => {
  const f = fixture(); const view = f.create();
  assert.equal(view.items.length, 2); assert.equal(view.items[0].status, 'active');
  assert.deepEqual(f.session.bookingDraft.values, {});
  assert.equal(f.create().id, view.id);
  f.session.activeRequest.requestId = randomUUID(); assert.throws(f.create, /chưa hoàn tất/);
  const other = fixture(); other.session.bookingDraft = { status: 'active' }; assert.throws(other.create, /bản nháp/);
});

test('Ảnh sai phiên bị chặn trước khi tạo, thêm hoặc sửa; ảnh chưa được phân công không tự chia cho các đơn', () => {
  const f = fixture(), image = 'https://res.cloudinary.com/demo/image/upload/hien-trang.jpg';
  const list = items(); list[0].seed.customerAttachments = [image];
  assert.throws(() => manageBookingPlan(f.context, { action: 'create', items: list }), /chưa được tải/);
  f.session.uploadedAttachments = [image]; manageBookingPlan(f.context, { action: 'create', items: list });
  assert.deepEqual(f.session.bookingPlan.items[0].seed.customerAttachments, [image]);
  assert.equal(f.session.bookingPlan.items[1].seed, undefined);
  assert.throws(() => f.action('append', { items: [{ ...items()[1], seed: { customerAttachments: ['https://khac.test/anh.jpg'] } }] }), /chưa được tải/);
});

test('Thêm việc khi đang soạn một đơn có thể giữ bản nháp làm mục đầu, không thay dữ liệu hoặc mất địa chỉ tạm', () => {
  const f = fixture();
  f.session.bookingDraft = { revision: 12, status: 'paused', values: { recipientName: 'Nguyễn An' }, draftAddress: { fullAddress: 'Địa chỉ tạm' }, sources: {}, missing: [], summary: [], choiceGroups: [] };
  const list = items(); delete list[0].seed;
  manageBookingPlan(f.context, { action: 'create', items: list, includeCurrentDraft: true });
  assert.equal(f.session.bookingDraft.values.recipientName, 'Nguyễn An');
  assert.equal(f.session.bookingDraft.draftAddress.fullAddress, 'Địa chỉ tạm');
  assert.ok(f.session.bookingDraft.revision > 12); assert.equal(f.session.bookingPlan.items[0].seedApplied, true);
  const invalid = fixture();
  assert.throws(() => manageBookingPlan(invalid.context, { action: 'create', items: list, includeCurrentDraft: true }), /Không còn bản nháp/);
  assert.equal(bookingPlanSchema.safeParse({ action: 'create', items: items(), includeCurrentDraft: true }).success, false);
});

test('Không chuyển mục khi chưa đặt; chỉ ghi nhận đúng kết quả thành công và đúng danh sách', () => {
  const f = fixture(); f.create();
  assert.throws(() => f.action('next'), /yêu cầu hiện tại/);
  for (const action of [completed(f.session, { status: 'UNKNOWN' }), completed(f.session, { tool: 'create_payment' }), completed(f.session, { preview: {} }),
    completed(f.session, { preview: { bookingPlanId: randomUUID(), bookingPlanItemId: f.session.bookingPlan.activeItemId } })]) recordPlannedBooking(f.session, action);
  assert.equal(f.session.bookingPlan.items[0].status, 'active');
  const action = completed(f.session); recordPlannedBooking(f.session, action);
  const revision = f.session.bookingPlan.revision; recordPlannedBooking(f.session, action);
  assert.equal(f.session.bookingPlan.revision, revision);
  assert.equal(f.session.bookingPlan.items[0].orderCode, 'ORD-THU-NGHIEM');
});

test('Chuyển sang việc kế tiếp không kế thừa thông tin riêng; phiên bản bản nháp tăng để chặn form cũ', () => {
  const f = fixture(); f.create();
  f.session.bookingDraft.values = { recipientName: 'Nguyễn An', recipientPhone: '0912345678', customerAttachments: ['ảnh'], voucherCode: 'MA-CU' };
  f.session.bookingDraft.revision = 42;
  recordPlannedBooking(f.session, completed(f.session)); f.action('next');
  assert.deepEqual(f.session.bookingDraft.values, {});
  assert.ok(f.session.bookingDraft.revision > 42);
  assert.equal(f.session.bookingPlan.items[0].status, 'created'); assert.equal(f.session.bookingPlan.items[1].status, 'active');
});

test('Tạm để lại giữ bản nháp, tiếp tục phục hồi đúng mục; bỏ mục cuối thì danh sách còn việc để lại sẽ tạm dừng', () => {
  const f = fixture(); f.create(); const first = f.session.bookingPlan.activeItemId;
  f.session.bookingDraft.values.recipientName = 'Trần Bình'; f.session.bookingDraft.revision = 15;
  f.action('defer'); assert.equal(f.session.bookingPlan.items[0].status, 'blocked');
  assert.throws(() => f.action('resume', { itemId: first }), /đang soạn/);
  f.action('skip'); assert.equal(f.session.bookingPlan.status, 'paused'); assert.equal(f.session.bookingDraft, undefined);
  f.action('resume', { itemId: first });
  assert.equal(f.session.bookingDraft.values.recipientName, 'Trần Bình'); assert.ok(f.session.bookingDraft.revision > 15);
  f.action('pause'); assert.equal(f.session.bookingDraft.status, 'paused');
  f.action('resume'); assert.equal(f.session.bookingDraft.status, 'active');
});

test('Bỏ danh sách không hủy đơn đã tạo; bỏ hết hoặc hoàn tất thì không cho sửa danh sách cũ', () => {
  for (const mode of ['cancel', 'skip', 'created']) {
    const f = fixture(); f.create(); recordPlannedBooking(f.session, completed(f.session));
    if (mode === 'cancel') f.action('cancel');
    else { f.action('next'); if (mode === 'skip') f.action('skip'); else recordPlannedBooking(f.session, completed(f.session)); }
    assert.equal(f.session.bookingPlan.items[0].orderCode, 'ORD-THU-NGHIEM');
    assert.equal(f.session.bookingPlan.status, mode === 'cancel' ? 'cancelled' : 'completed');
    assert.throws(() => f.action('append', { items: [items()[0]] }), /đã kết thúc/);
  }
});

test('Bỏ mục lúc tạm dừng không tự mở mục tiếp theo; không giữ nút thử lại của mục đã bỏ', () => {
  const f = fixture(); f.create(); f.action('pause');
  f.session.recovery = { tool: 'update_booking_draft' };
  f.action('skip');
  assert.equal(f.session.bookingPlan.status, 'paused'); assert.equal(f.session.bookingDraft, undefined);
  assert.equal(f.session.recovery, undefined); assert.equal(f.session.bookingPlan.items[1].status, 'queued');
  assert.throws(() => f.action('resume', { itemId: randomUUID() }), /Không tìm thấy yêu cầu/);
  assert.throws(() => f.action('resume', { itemId: f.session.bookingPlan.items[0].id }), /đã bỏ/);
  f.action('resume'); assert.equal(f.session.bookingPlan.items[1].status, 'active');
});

test('Xác nhận đang chờ hoặc kết quả tạo đơn/thanh toán chưa rõ chặn mọi đổi tiến độ; view vẫn đọc được', () => {
  for (const change of [{ pendingAction: { status: 'WAITING_CONFIRMATION' } }, { requiresReconciliation: true },
    { actions: [{ status: 'UNKNOWN', tool: 'create_booking' }] }, { actions: [{ status: 'EXECUTING', tool: 'create_payment' }] }]) {
    const f = fixture(); f.create(); Object.assign(f.session, change);
    for (const action of ['next', 'skip', 'defer', 'pause', 'resume', 'cancel']) assert.throws(() => f.action(action), /đối soát/);
    assert.equal(manageBookingPlan(f.context, { action: 'view' }).items.length, 2);
  }
});

test('Chặn phiên bản cũ, sửa mục đã tạo/đang soạn và quá giới hạn; chỉ sửa mục chưa bắt đầu', () => {
  const f = fixture(); const view = f.create();
  assert.throws(() => manageBookingPlan(f.context, { action: 'pause', planId: view.id, revision: 0 }), /đã thay đổi/);
  assert.throws(() => f.action('edit', { itemId: view.items[0].id, ...items()[0] }), /Chỉ sửa/);
  f.action('edit', { itemId: view.items[1].id, label: 'Sửa vòi bếp', request: 'Sửa vòi nước ở bếp vào buổi chiều' });
  assert.equal(f.session.bookingPlan.items[1].label, 'Sửa vòi bếp');
  assert.throws(() => f.action('append', { items: Array(9).fill(items()[0]) }), /tối đa 10/);
  const safe = bookingPlanView(f.session); assert.equal(safe.items[0].seed, undefined); assert.equal(safe.items[0].draft, undefined);
  assert.deepEqual(bookingPlanView(structuredClone(f.session)), safe);
});

// Dùng điều phối, xác nhận và graph thật; thay service có tác dụng ngoài bằng fixture.
function loader(mocks, env = {}) {
  const root = path.resolve(__dirname, '../src'), cache = new Map();
  const mongoose = require('mongoose');
  const isolated = { ...mongoose, model: mongoose.model.bind(new mongoose.Mongoose()) };
  function load(file) {
    const filename = path.resolve(root, file);
    if (cache.has(filename)) return cache.get(filename);
    const exports = {}; cache.set(filename, exports);
    const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
    vm.runInNewContext(code, { exports, Date, Map, Set, Buffer, URL, AbortController, AbortSignal, DOMException, JSON, structuredClone, console, setTimeout, clearTimeout,
      process: { env, stdout: { isTTY: false } }, require(name) { const key = Object.keys(mocks).find(key => name.endsWith(key));
        if (key) return mocks[key];
        if (name === 'mongoose') return isolated;
        return name.startsWith('.') ? load(path.relative(root, path.resolve(path.dirname(filename), name + '.ts'))) : require(name);
      } }, { filename }); return exports;
  }
  return load;
}

test('Chuẩn hóa xuống dòng của trợ lý khi lưu và hiển thị lịch sử, giữ nguyên tin của khách và công cụ', () => {
  const load = loader({ '/agentBooking.service': {}, '/agentAddress.service': {}, '/agentPayment.service': {},
    '/agentOrderProgress.service': {}, '/agentAssignedProvider.service': {}, '/agentFeedback.service': {} });
  const { MessageRepository } = load('ai/session/message.repository.ts');
  const { sessionView } = load('ai/agent/agent.service.ts');
  const session = newSession(randomUUID(), user.id);
  const messages = new MessageRepository();
  const raw = 'Handigo hỗ trợ bạn:\\n- Đặt dịch vụ\\r\\n- Tra cứu đơn\\\\n\\\\nBạn cần giúp gì?';
  const readable = 'Handigo hỗ trợ bạn:\n- Đặt dịch vụ\n- Tra cứu đơn\n\nBạn cần giúp gì?';
  messages.append(session, 'user', raw);
  messages.append(session, 'tool', '{"text":"Giữ nguyên \\n để đọc lại JSON"}', 'cong_cu');
  messages.append(session, 'assistant', raw);
  assert.equal(session.conversation[0].content, raw);
  assert.equal(JSON.parse(session.conversation[1].content).text, 'Giữ nguyên \n để đọc lại JSON');
  assert.equal(session.conversation[2].content, readable);
  session.conversation.push({ ...session.conversation[2], id: randomUUID(), content: raw });
  assert.deepEqual([...sessionView(session).messages.map(item => item.content)], [raw, readable, readable]);
});

test('Lời chào riêng trả lời ngay; đặt lịch, ảnh và phiên đang xử lý vẫn đi theo luồng tương ứng', async () => {
  const load = loader({ '/agentBooking.service': {}, '/agentAddress.service': {}, '/agentPayment.service': {},
    '/agentOrderProgress.service': {}, '/agentAssignedProvider.service': {}, '/agentFeedback.service': {} });
  const { AgentLoop } = load('ai/agent/agent-loop.service.ts');
  const { AgentService } = load('ai/agent/agent.service.ts');
  const { ToolRegistry } = load('ai/tools/tool-registry.ts');
  const { runCustomerModelGraph } = load('ai/graphs/customer-model.graph.ts');
  const session = newSession(randomUUID(), user.id);
  const draft = { status: 'active', revision: 1, values: {}, sources: {}, missing: ['Chọn dịch vụ'], summary: [], choiceGroups: [] };
  let calls = 0, draftCalls = 0;
  const registry = new ToolRegistry().register({ name: 'update_booking_draft', roles: ['CUSTOMER'],
    requiresConfirmation: false, mutates: false, inputSchema: z.object({}), execute: async () => {
      draftCalls++;
      session.bookingDraft = draft;
      return draft;
    } });
  const loop = new AgentLoop({ generate: async () => {
    calls++;
    return calls === 1 ? { type: 'TOOL_CALL', tool: 'update_booking_draft', arguments: {} }
      : { type: 'FINAL', message: 'Đã xử lý qua model.' };
  } }, registry, { maxIterations: 8, timeoutMs: 1000, systemPrompt: '' }, undefined, runCustomerModelGraph);
  const service = new AgentService({ acquire: async () => ({ session, lockId: 'khóa' }), save: async () => {}, release: async () => {} }, loop);
  const send = input => service.send(user, session.id, { requestId: randomUUID(), ...input });
  const greeting = { requestId: randomUUID(), message: '  CHÀO!  ' };
  for (let i = 0; i < 2; i++) {
    const view = await service.send(user, session.id, greeting);
    assert.equal(view.messages.at(-1).content, 'Chào bạn! Bạn cần Handigo hỗ trợ dịch vụ gì hôm nay?');
    assert.equal(view.messages.length, 2);
    assert.equal(view.bookingDraft, null);
  }
  assert.equal(calls, 0);
  await send({ message: 'Chào, tôi muốn đặt vệ sinh máy lạnh' });
  assert.equal(draftCalls, 1);
  const bookingCalls = calls;
  await send({ message: 'Xin chào!' });
  assert.equal(calls, bookingCalls + 1);
  session.bookingDraft = undefined;
  session.uploadedAttachments = ['https://example.com/anh.png'];
  await send({ message: 'Hello!', customerAttachments: session.uploadedAttachments });
  assert.equal(calls, bookingCalls + 2);
  session.pendingAction = { id: randomUUID(), tool: 'save_booking_address', preview: {}, status: 'WAITING_CONFIRMATION',
    expiresAt: new Date(Date.now() + 60000).toISOString() };
  const pending = await send({ message: 'Chào!' });
  assert.equal(pending.state, 'WAITING_CONFIRMATION');
  assert.equal(calls, bookingCalls + 2);
});

for (const useGraph of [false, true]) test(`Yêu cầu ngoài phạm vi kết thúc mà không bật nút tiếp tục (${useGraph ? 'graph' : 'legacy'})`, async () => {
  const load = loader({ '/agentBooking.service': {}, '/agentAddress.service': {}, '/agentPayment.service': {},
    '/agentOrderProgress.service': {}, '/agentAssignedProvider.service': {}, '/agentFeedback.service': {} });
  const { AgentLoop } = load('ai/agent/agent-loop.service.ts');
  const { AgentService } = load('ai/agent/agent.service.ts');
  const { ToolRegistry } = load('ai/tools/tool-registry.ts');
  const message = 'Handigo chưa hỗ trợ đặt vé máy bay.';
  const session = newSession(randomUUID(), user.id);
  const loop = new AgentLoop({ generate: async () => ({ type: 'ERROR', message }) }, new ToolRegistry(),
    { maxIterations: 8, timeoutMs: 1000, systemPrompt: '' }, undefined,
    useGraph ? load('ai/graphs/customer-model.graph.ts').runCustomerModelGraph : undefined);
  const service = new AgentService({ acquire: async () => ({ session, lockId: 'khóa' }), save: async () => {}, release: async () => {} }, loop);
  const view = await service.send(user, session.id, { requestId: randomUUID(), message: 'Handigo có hỗ trợ đặt vé máy bay không?' });
  assert.equal(view.state, 'WAITING_USER_INPUT');
  assert.equal(view.messages.at(-1).content, message);
  assert.equal(view.retryableStep, null);
  assert.equal(view.interruptedRequest, null);
  assert.equal(view.requiresReconciliation, false);
});

test('Tra cứu không mở bản nháp hoặc đổi voucher dù model yêu cầu cập nhật bản nháp', async () => {
  const load = loader({ '/agentBooking.service': {}, '/agentAddress.service': {} });
  const { AgentLoop } = load('ai/agent/agent-loop.service.ts');
  const { ToolRegistry } = load('ai/tools/tool-registry.ts');
  let draftCalls = 0;
  const registry = new ToolRegistry().register({ name: 'update_booking_draft', requiresConfirmation: false, mutates: false,
    roles: ['CUSTOMER'], inputSchema: z.object({}), execute: async () => { draftCalls++; return {}; } });
  const loop = new AgentLoop({ generate: async () => ({ type: 'TOOL_CALL', tool: 'update_booking_draft', arguments: {} }) },
    registry, { maxIterations: 8, timeoutMs: 1000, systemPrompt: '' });
  for (const message of ['List danh sách thợ có đánh giá tốt dịch vụ sửa chữa điều hòa', 'Xem giá sửa điều hòa',
    'Kiểm tra lịch trống ngày mai', 'Kiểm tra mã ABC', 'Xem voucher']) {
    const { session, context } = fixture();
    session.activeRequest.input.message = message;
    session.conversation.push({ role: 'user', content: message });
    if (message.includes('voucher') || message.includes('mã')) {
      session.bookingDraft = { status: 'paused', revision: 4, values: { serviceId, voucherCode: 'MÃCŨ' } };
    }
    assert.equal(loop.planTurn(session, context), null);
    await loop.run(session, context, async () => {});
    assert.equal(session.bookingDraft?.values.voucherCode, session.bookingDraft ? 'MÃCŨ' : undefined);
    assert.equal(session.bookingDraft?.revision, session.bookingDraft ? 4 : undefined);
    assert.equal(session.bookingDraft?.status, session.bookingDraft ? 'paused' : undefined);
  }
  assert.equal(draftCalls, 0);
});

test('Danh sách thợ theo điểm trả kết quả tra cứu; chọn đặt từ lịch sử mới mở bản nháp', async () => {
  const ids = [];
  const load = loader({ '/agentBooking.service': { AgentBookingService: { ratedProviders: async id => {
    ids.push(id);
    return { serviceName: 'Sửa chữa điều hòa', providers: [{ name: 'Nguyễn An', averageRating: 4.8, totalFeedbacks: 12 }] };
  } } }, '/agentAddress.service': { agentAddressSchema: z.object({}) } });
  const { AgentLoop } = load('ai/agent/agent-loop.service.ts');
  const { ToolRegistry } = load('ai/tools/tool-registry.ts');
  const { listRatedServiceProvidersTool } = load('ai/tools/implementations/booking-extras.tools.ts');
  const { parseBookingHistoryRequest } = load('ai/agent/booking-history.ts');
  const { session, context } = fixture();
  const message = 'Liệt kê danh sách thợ có đánh giá tốt dịch vụ sửa chữa điều hòa';
  session.activeRequest.input.message = message;
  session.conversation.push({ role: 'user', content: message });
  let calls = 0;
  const loop = new AgentLoop({ generate: async ({ tools }) => {
    calls++;
    assert.ok(tools.some(tool => tool.name === 'list_rated_service_providers'));
    return { type: 'TOOL_CALL', tool: 'list_rated_service_providers', arguments: { serviceId } };
  } }, new ToolRegistry({}, true).register(listRatedServiceProvidersTool), { maxIterations: 8, timeoutMs: 1000, systemPrompt: '' });
  assert.match(await loop.run(session, context, async () => {}), /Nguyễn An.*4,8 sao.*12 lượt/);
  assert.equal(calls, 1);
  assert.deepEqual(ids, [serviceId]);
  assert.equal(session.bookingDraft, undefined);
  const orderId = '444444444444444444444444';
  session.conversation.push({ role: 'assistant', bookingSearch: { kind: 'previous_providers', items: [
    { orderId, orderCode: 'ORD-CŨ', providerId: user.id, serviceId, status: 'completed' },
  ] } });
  assert.match(parseBookingHistoryRequest(`Chọn thợ từ đơn ${orderId} (ORD-CŨ).`, session).error, /muốn đặt dịch vụ/);
  assert.equal(parseBookingHistoryRequest(`Đặt dịch vụ với thợ từ đơn ${orderId} (ORD-CŨ).`, session).tool, 'update_booking_draft');
});

test('Thêm địa chỉ vào sổ không chọn địa chỉ cho bản nháp đang có', async () => {
  const load = loader({ '/agentBooking.service': {}, '/agentAddress.service': {} });
  const { AgentLoop } = load('ai/agent/agent-loop.service.ts');
  const { ToolRegistry } = load('ai/tools/tool-registry.ts');
  const { session, context } = fixture();
  const message = 'Thêm địa chỉ 12 Lê Lợi';
  session.activeRequest.input.message = message;
  session.conversation.push({ role: 'user', content: message });
  session.bookingDraft = { status: 'active', revision: 1, values: { addressId } };
  const args = [];
  const registry = new ToolRegistry().register({ name: 'save_booking_address', roles: ['CUSTOMER'],
    mutates: true, requiresConfirmation: true, inputSchema: z.object({ useForBooking: z.boolean() }),
    preview: async (_context, input) => { args.push(input.useForBooking); return {}; } });
  const loop = new AgentLoop({ generate: async () => ({ type: 'TOOL_CALL', tool: 'save_booking_address', arguments: { useForBooking: true } }) },
    registry, { maxIterations: 8, timeoutMs: 1000, systemPrompt: '' });
  await loop.run(session, context, async () => {});
  assert.deepEqual(args, [false]);
  assert.equal(session.pendingAction.tool, 'save_booking_address');
  assert.equal(session.pendingAction.status, 'WAITING_CONFIRMATION');
  assert.equal(session.bookingDraft.values.addressId, addressId);
});

for (const Provider of [OpenAIProvider, GeminiProvider]) test(`Yêu cầu đặt lịch kèm địa chỉ mở form đặt đơn (${Provider.name})`, async ({ mock }) => {
  const addressText = 'Tòa nhà Alpha';
  const { session, context } = fixture();
  const message = `Đặt giặt sofa tại ${addressText} và thanh toán tiền mặt`;
  session.activeRequest.input.message = message;
  session.conversation.push({ role: 'user', content: message, createdAt: new Date().toISOString() });
  const booking = {
    service: async () => ({ id: serviceId, name: 'Giặt sofa', serviceType: 'fixed_price', fixedPrice: 100000, options: [] }),
    addresses: async () => [], vouchers: async () => [], price: async () => ({ amount: 100000 }),
    preview: async (_userId, args, draftAddress) => ({ ...args, fullAddress: draftAddress.payload.fullAddress, title: 'Đặt dịch vụ' }),
  };
  const stage = mock.fn(async (_userId, args) => {
    assert.equal(args.useForBooking, true);
    return { addressId, draftAddress: { id: addressId, userId: user.id, payload: { fullAddress: args.addressText, ward: 'Hải Châu', province: 'Đà Nẵng' } } };
  });
  const addressPreview = mock.fn(async () => ({}));
  const load = loader({ '/agentBooking.service': { AgentBookingService: booking },
    '/agentAddress.service': { AgentAddressService: { stage } }, '/agentPayment.service': {}, '/agentOrderProgress.service': {},
    '/agentAssignedProvider.service': {}, '/agentFeedback.service': { agentFeedbackSchema: z.object({}) },
    '/bookingPolicy.service': { getCustomerBookingPolicies: async () => ({ version: 'a'.repeat(64) }) } });
  const { AgentLoop } = load('ai/agent/agent-loop.service.ts');
  const { ToolRegistry } = load('ai/tools/tool-registry.ts');
  const registry = new ToolRegistry({}, true)
    .register(load('ai/tools/implementations/update-booking-draft.tool.ts').createUpdateBookingDraftTool(booking))
    .register(load('ai/tools/implementations/create-booking.tool.ts').createBookingTool)
    .register({ name: 'save_booking_address', description: 'Chuẩn bị địa chỉ', roles: ['CUSTOMER'], mutates: true, requiresConfirmation: true,
      inputSchema: z.object({ addressText: z.string(), useForBooking: z.boolean().default(true) }), preview: addressPreview });
  const addressCall = { tool: 'save_booking_address', args: { addressText, ...(Provider === OpenAIProvider ? { useForBooking: false } : {}) } };
  const calls = [{ tool: 'select_tool_group', args: { intent: 'booking' } }, addressCall,
    { tool: 'update_booking_draft', args: { serviceId, addressPreference: addressText, paymentMethod: 'cash' } }, addressCall];
  mock.method(globalThis, 'fetch', async () => {
    const next = calls.shift();
    assert.ok(next);
    if (Provider === GeminiProvider) return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [
      { functionCall: { name: next.tool, args: next.args } },
    ] } }] });
    return Response.json({ choices: [{ finish_reason: 'tool_calls', message: { tool_calls: [
      { type: 'function', function: { name: next.tool, arguments: JSON.stringify(next.args) } },
    ] } }] });
  });
  const provider = new Provider({ apiKey: 'gia-lap', model: Provider === GeminiProvider ? 'gemini-3.5-flash-lite' : 'gpt-4.1-mini', temperature: 0.2, timeoutMs: 2000 });
  const { runCustomerModelGraph } = load('ai/graphs/customer-model.graph.ts');
  const loop = new AgentLoop(provider, registry, { maxIterations: 8, timeoutMs: 2000, systemPrompt: '' }, undefined, runCustomerModelGraph);
  await loop.run(session, context, async () => {});
  assert.equal(session.pendingAction?.tool, 'create_booking');
  assert.equal(session.pendingAction.preview.fullAddress, addressText);
  assert.equal(session.pendingAction.arguments.paymentMethod, 'cash');
  assert.equal(stage.mock.callCount(), 1);
  assert.equal(addressPreview.mock.callCount(), 0);
  assert.equal(calls.length, 0);
});

test('FAQ công khai trả lời trước model, kiểm tra bản công bố và bỏ qua khi câu hỏi phụ thuộc ngữ cảnh', async () => {
  const f = fixture();
  const env = { AI_KNOWLEDGE_ENABLED: 'true' };
  const filters = [];
  let published = true, calls = 0;
  const load = loader({
    '/agentBooking.service': { AgentBookingService: {} }, '/agentAddress.service': {},
    '/agentPayment.service': { agentPaymentResultSchema: z.object({}) },
    '/aiKnowledge.model': { AiKnowledgeDocument: { exists: filter => {
      filters.push(filter);
      return { maxTimeMS() { return this; }, exec: async () => published ? { _id: filter._id } : null };
    } } },
  }, env);
  const { AgentLoop } = load('ai/agent/agent-loop.service.ts');
  const { ToolRegistry } = load('ai/tools/tool-registry.ts');
  const { runCustomerModelGraph } = load('ai/graphs/customer-model.graph.ts');
  const { measureCustomerStage, observeCustomerTurn } = load('ai/runtime/customer-runtime-metrics.ts');
  const tool = { name: 'search_customer_knowledge', description: 'Tra cứu kiến thức công khai', roles: ['CUSTOMER'],
    mutates: false, requiresConfirmation: false, inputSchema: z.object({}) };
  const model = { generate: async () => { calls++; return { type: 'FINAL', message: 'Phản hồi từ model' }; } };
  const loop = new AgentLoop(model, new ToolRegistry().register(tool),
    { maxIterations: 8, timeoutMs: 1000, systemPrompt: '' }, undefined, runCustomerModelGraph);
  const events = [];
  const send = async (message, attachments) => {
    f.session.activeRequest = { requestId: randomUUID(), digest: randomUUID(),
      input: { message, customerAttachments: attachments } };
    f.session.conversation.push({ role: 'user', content: message, customerAttachments: attachments });
    await observeCustomerTurn(async () => {
      await loop.run(f.session, f.context, async () => {});
      return f.session;
    }, event => events.push(event));
    return f.session.conversation.at(-1).content;
  };

  const question = 'Handigo hỗ trợ thanh toán bằng cách nào?';
  assert.match(await send(question), /ví Handigo.*PayOS.*tiền mặt/);
  assert.equal(calls, 0);
  assert.equal(f.session.state, 'COMPLETED');
  assert.equal(filters[0].status, 'active');
  assert.equal(filters[0].scope, 'CUSTOMER_PUBLIC');
  assert.ok(Object.keys(filters[0]).some(key => /^publications\.[a-f0-9]{64}$/.test(key)));
  assert.equal(events[0].cache[0].hits, 1);
  assert.equal(events[0].stages.some(item => item.stage === 'model_request'), false);

  assert.equal(await send(question, ['https://example.com/anh.png']), 'Phản hồi từ model');
  assert.equal(await send('Đơn này thanh toán bằng cách nào?'), 'Phản hồi từ model');
  assert.equal(filters.length, 1);
  published = false;
  assert.equal(await send(question), 'Phản hồi từ model');
  assert.equal(filters.length, 2);
  assert.equal(events.at(-1).cache[0].misses, 1);
  assert.equal(calls, 3);
  assert.equal(await loop.answerBookingFaq(f.session, { ...f.context, user: { ...user, role: 'PROVIDER' } }), undefined);
  assert.equal(filters.length, 2);

  const summary = new (load('ai/runtime/customer-metrics-summary.ts').CustomerMetricsSummary)();
  for (const event of events) summary.add(event);
  await observeCustomerTurn(() => measureCustomerStage('model_request', async () => f.session), event => summary.add(event));
  const report = summary.report();
  assert.equal(report.modelCalls, 4);
  assert.equal(report.cache.find(item => item.name === 'faq').hitRate, 1 / 3);
});

test('FAQ cách đặt dịch vụ và tra trạng thái đơn vẫn trả lời khi model quá tải', async () => {
  const load = loader({
    '/agentBooking.service': { AgentBookingService: {} }, '/agentAddress.service': {},
    '/agentPayment.service': { agentPaymentResultSchema: z.object({}) },
  });
  const { AgentLoop } = load('ai/agent/agent-loop.service.ts');
  const { ToolRegistry } = load('ai/tools/tool-registry.ts');
  const { ProviderHttpError } = load('ai/llm/providers/provider-http.ts');
  const { runCustomerModelGraph } = load('ai/graphs/customer-model.graph.ts');
  const registry = new ToolRegistry().register({ name: 'search_customer_knowledge', roles: ['CUSTOMER'],
    inputSchema: z.object({}), mutates: false, requiresConfirmation: false })
    .register({ name: 'get_booking', roles: ['CUSTOMER'],
      inputSchema: z.object({ orderId: z.string() }), mutates: false, requiresConfirmation: false,
      execute: async (context, args) => {
        assert.equal(context.user.id, user.id);
        assert.equal(args.orderId, serviceId);
        return { orderId: serviceId, orderCode: 'ORD-THU-NGHIEM', status: 'accepted', paymentStatus: 'paid' };
      } });
  let modelCalls = 0;
  const loop = new AgentLoop({ generate: async () => { modelCalls++; throw new ProviderHttpError(429); } }, registry,
    { maxIterations: 8, timeoutMs: 1000, systemPrompt: '' }, undefined, runCustomerModelGraph);
  async function send(message, orderId) {
    const f = fixture();
    f.session.activeRequest.input.message = message;
    if (orderId) f.session.viewedOrder = { orderId, orderCode: 'ORD-THU-NGHIEM' };
    f.session.conversation.push({ role: 'user', content: message });
    await loop.run(f.session, f.context, async () => {});
    return f.session.conversation.at(-1).content;
  }
  assert.equal(await send('Tư vấn giúp tôi dịch vụ vệ sinh máy lạnh'), 'Tư vấn giúp tôi dịch vụ vệ sinh máy lạnh');
  assert.match(await send('Đặt dịch vụ trên Handigo như thế nào?'), /Chọn dịch vụ/);
  assert.match(await send('Đơn của tôi đến đâu rồi?', serviceId), /ORD-THU-NGHIEM.*thợ đã nhận.*Đã thanh toán/);
  assert.equal(modelCalls, 1);
});

test('Phiên thử nghiệm chỉ đọc vẫn trả lời FAQ khi mô hình không nhận thêm lượt', async () => {
  const load = loader({});
  const { ReadOnlyAgentRuntime, InProcessGraphPilotAccess } = load('ai/runtime/agent-runtime.ts');
  const { ToolRegistry } = load('ai/tools/tool-registry.ts');
  const { MemorySaver } = require('@langchain/langgraph');
  const registry = new ToolRegistry().register({ name: 'search_customer_knowledge', roles: ['CUSTOMER'],
    inputSchema: z.object({}), mutates: false, requiresConfirmation: false });
  const runtime = new ReadOnlyAgentRuntime({ registry, checkpointer: new MemorySaver(),
    provider: { generate: async () => assert.fail('FAQ không cần gọi mô hình') } }, new InProcessGraphPilotAccess());
  const result = await runtime.send(user, randomUUID(), { requestId: randomUUID(), message: 'Làm sao để đặt dịch vụ trên Handigo?' });
  assert.equal(result.state, 'COMPLETED');
  assert.match(result.conversation.at(-1).content, /Chọn dịch vụ/);
});

test('Cache danh mục gộp truy vấn, hết hạn, và không ghi lại kết quả cũ sau vô hiệu hóa', async ({ mock }) => {
  mock.timers.enable({ apis: ['Date'] });
  let loads = 0;
  let releaseOld;
  const load = loader({
    '/category.model': { Category: { distinct: () => {
      loads++;
      if (loads === 3) return new Promise(resolve => { releaseOld = resolve; });
      return Promise.resolve([addressId]);
    }, findOne: async () => ({ isActive: true, save: async () => {} }) } },
    '/service.model': { Service: {
      collection: { name: 'services' },
      countDocuments: async filter => filter.categoryId.$in.length,
      find: () => ({ select() { return this; }, sort() { return this; }, limit() { return this; }, lean: async () => [] }),
    } },
    '/order.model': { Order: { aggregate: async () => [] } },
  });
  const { getAgentServiceCatalog: catalog } = load('services/agentCatalog.service.ts');
  const { deleteCategory } = load('services/category.service.ts');
  const lookups = [];
  const record = hit => lookups.push(hit);
  const [first, second] = await Promise.all([catalog(record), catalog(record)]);
  assert.equal(first.total, 1);
  assert.equal(second.total, 1);
  first.total = 99;
  assert.equal((await catalog(record)).total, 1);
  assert.equal(loads, 1);
  assert.deepEqual(lookups, [false, true, true]);
  mock.timers.tick(60_001);
  await catalog(record);
  assert.equal(loads, 2);
  mock.timers.tick(60_001);
  const old = catalog(record);
  await deleteCategory(addressId);
  assert.equal((await catalog(record)).total, 1);
  releaseOld([]);
  assert.equal((await old).total, 0);
  assert.equal((await catalog(record)).total, 1);
  assert.equal(loads, 4);
  assert.equal((await catalog()).total, 1);
  assert.equal(loads, 4);
});

test('Cache embedding chỉ dùng chung cụm công khai và tách riêng thế hệ embedding', async ({ mock }) => {
  mock.timers.enable({ apis: ['Date'] });
  const load = loader({});
  const { cacheQueryEmbeddings } = load('ai/knowledge/embeddings/query-embedding-cache.ts');
  let calls = 0;
  let unavailable = false;
  const loadVector = async () => {
    calls++;
    if (unavailable) throw new Error('Embedding tạm lỗi');
    return [[calls]];
  };
  const provider = cacheQueryEmbeddings({ generation: 'generation-a', embed: loadVector });
  const other = cacheQueryEmbeddings({ generation: 'generation-b', embed: loadVector });
  const signal = new AbortController().signal;
  const query = ['phương thức thanh toán'];
  const first = await provider.embed(query, 'query', signal);
  first[0][0] = 99;
  assert.equal((await provider.embed(query, 'query', signal))[0][0], 1);
  assert.equal((await other.embed(query, 'query', signal))[0][0], 2);
  await provider.embed(query, 'document', signal);
  const privateQuery = ['phương thức thanh toán của đơn tôi'];
  await provider.embed(privateQuery, 'query', signal);
  await provider.embed(privateQuery, 'query', signal);
  assert.equal(calls, 5);
  mock.timers.tick(600_001);
  unavailable = true;
  await assert.rejects(provider.embed(query, 'query', signal), /tạm lỗi/);
  unavailable = false;
  assert.equal((await provider.embed(query, 'query', signal))[0][0], 7);
  const aborted = new AbortController();
  aborted.abort(new Error('Đã hủy'));
  await assert.rejects(provider.embed(query, 'query', aborted.signal), /Đã hủy/);
  assert.equal(calls, 7);
});

test('Nhiều người hỏi cùng cụm công khai chỉ tạo một embedding và có thể hủy riêng từng lượt', async () => {
  const { cacheQueryEmbeddings } = loader({})('ai/knowledge/embeddings/query-embedding-cache.ts');
  let calls = 0;
  let finish;
  const response = new Promise((resolve) => { finish = resolve; });
  const provider = cacheQueryEmbeddings({ generation: 'generation-burst', embed: async (_query, _purpose, signal) => {
    calls++;
    const result = await response;
    signal.throwIfAborted();
    return result;
  } });
  const canceled = new AbortController();
  const first = provider.embed([' CÁCH ĐẶT DỊCH VỤ '], 'query', canceled.signal);
  const others = Array.from({ length: 30 }, () => provider.embed(['cách đặt dịch vụ'], 'query', new AbortController().signal));
  canceled.abort(new Error('Đã hủy'));
  finish([[123]]);
  await assert.rejects(first, /Đã hủy/);
  assert.equal((await Promise.all(others)).filter((result) => result[0][0] === 123).length, 30);
  assert.equal(calls, 1);
});

test('Công cụ tra cứu Atlas tự dùng lại embedding và đọc nguồn mỗi lượt', async () => {
  let embeddings = 0;
  let searches = 0;
  const load = loader({
    '/embedding-provider': { createEmbeddingProvider: ({ generation }) => ({ generation, embed: async () => [[++embeddings]] }) },
    '/atlas-retriever': { retrieveAtlasKnowledge: async (query, _topic, _config, provider, signal) => {
      searches++;
      assert.equal((await provider.embed([query], 'query', signal))[0][0], 1);
      return [{ title: `Kết quả ${searches}` }];
    } },
  }, { AI_KNOWLEDGE_ENABLED: 'true' });
  const { searchCustomerKnowledgeTool } = load('ai/tools/implementations/search-customer-knowledge.tool.ts');
  const { context } = fixture();
  const args = { query: 'phương thức thanh toán' };
  assert.equal((await searchCustomerKnowledgeTool.execute(context, args)).articles[0].title, 'Kết quả 1');
  assert.equal((await searchCustomerKnowledgeTool.execute(context, args)).articles[0].title, 'Kết quả 2');
  assert.equal(embeddings, 1);
});

test('Lỗi công cụ ở nhánh trực tiếp có log nhận diện, giữ cơ chế thử lại và không lộ dữ liệu đầu vào', async () => {
  const logs = [];
  const load = loader({
    '/logger': { createLogger: scope => ({ warn: (message, details) => logs.push({ scope, message, details }) }) },
    '/agentBooking.service': { AgentBookingService: {} }, '/agentAddress.service': {},
    '/agentPayment.service': { agentPaymentResultSchema: z.object({}) },
  });
  const { AgentLoop } = load('ai/agent/agent-loop.service.ts');
  const { ToolRegistry } = load('ai/tools/tool-registry.ts');
  for (const name of ['update_booking_draft', 'analyze_repair_images']) {
    const f = fixture();
    const tool = { name, description: 'Công cụ thử nghiệm', inputSchema: z.object({ description: z.string() }),
      roles: ['CUSTOMER'], mutates: false, requiresConfirmation: false,
      execute: async () => { throw Object.assign(new Error('Chi tiết nội bộ không được công bố'), { name: 'MongoNetworkError', code: 'ECONNRESET' }); } };
    const registry = new ToolRegistry().register(tool);
    const loop = new AgentLoop({ generate: async () => assert.fail('Nhánh trực tiếp không gọi model') }, registry,
      { maxIterations: 8, timeoutMs: 20000, systemPrompt: '' });
    const reply = await loop.executeTurnPlan(f.session, f.context, async () => {},
      { kind: 'history', tool: name, args: { description: 'Nội dung riêng của khách' } });
    assert.equal(f.session.state, 'FAILED');
    assert.equal(f.session.requiresReconciliation, false);
    assert.equal(f.session.recovery.tool, name);
    assert.match(reply, name === 'update_booking_draft' ? /Chưa chuẩn bị được thông tin đặt lịch/ : /Chưa đọc được ảnh hiện trạng/);
    const log = logs.at(-1);
    assert.equal(log.scope, 'AgentTool');
    assert.equal(log.details.tool, name);
    assert.equal(log.details.stage, 'execute');
    assert.equal(log.details.errorType, 'MongoNetworkError');
    assert.equal(log.details.errorCode, 'ECONNRESET');
    assert.equal(log.details.requestId, f.session.activeRequest.requestId);
    assert.doesNotMatch(JSON.stringify(log), /Nội dung riêng|Chi tiết nội bộ/);
  }
});

for (const legacy of [false, true]) test(`Tiếp tục đọc đúng ảnh và mô tả của lượt lỗi (${legacy ? 'phiên cũ chưa ghim ảnh' : 'phiên mới ghim ảnh'})`, async () => {
  const reads = [];
  const url = 'https://example.com/dieu-hoa.png', unrelated = 'https://example.com/anh-cu.png';
  const description = 'Điều hòa rò nước, xem ảnh giúp tôi';
  const load = loader({
    '/logger': { createLogger: () => ({ warn() {} }) },
    '/agentBooking.service': { AgentBookingService: { search: async () => [] } }, '/agentAddress.service': {},
    '/agentPayment.service': { agentPaymentResultSchema: z.object({}) },
    '/repairNews.service': { searchRepairArticles: async () => [] },
    '/repairImageAnalysis.service': { analyzeRepairImages: async (urls, text) => {
      reads.push({ urls: [...urls], description: text });
      if (reads.length === 1) throw new Error('Lỗi đọc ảnh thử nghiệm');
      return { relevant: true, readable: true, device: 'Điều hòa', observations: ['Nước chảy từ điều hòa'], errorCodes: [], visibleHazards: [], questions: [] };
    } },
  });
  const { AgentLoop } = load('ai/agent/agent-loop.service.ts');
  const { ToolRegistry } = load('ai/tools/tool-registry.ts');
  const tool = load('ai/tools/implementations/analyze-repair-images.tool.ts').analyzeRepairImagesTool;
  const registry = new ToolRegistry().register(tool);
  const loop = new AgentLoop({ generate: async () => assert.fail('Chưa cần model để đọc lại ảnh') }, registry,
    { maxIterations: 8, timeoutMs: 20000, systemPrompt: '' });
  const f = fixture();
  f.session.uploadedAttachments = [url, unrelated];
  f.session.conversation.push({ role: 'user', content: 'Ảnh của yêu cầu đã xong', customerAttachments: [unrelated] },
    { role: 'user', content: description, customerAttachments: [url] });
  await loop.execute(f.session, f.context, tool, { description }, async () => {});
  assert.equal(f.session.recovery.tool, 'analyze_repair_images');
  assert.equal(f.session.recovery.arguments.description, description);
  if (legacy) delete f.session.recovery.arguments.customerAttachments;
  else assert.deepEqual([...f.session.recovery.arguments.customerAttachments], [url]);
  f.session.conversation.push({ role: 'user', content: 'Tiếp tục yêu cầu.' }, { role: 'user', content: 'Tiếp tục yêu cầu.' });
  f.session.activeRequest = { requestId: randomUUID(), digest: 'thu-lai', input: { message: 'Tiếp tục yêu cầu.' } };
  const plan = loop.planTurn(f.session, f.context);
  assert.equal(plan.tool, tool.name);
  assert.deepEqual([...plan.args.customerAttachments], [url]);
  await loop.executeTurnPlan(f.session, f.context, async () => {}, plan);
  assert.deepEqual(reads, [{ urls: [url], description }, { urls: [url], description }]);
  assert.equal(f.session.progress.at(-1).status, 'SUCCEEDED');
  assert.equal(f.session.recovery, undefined);
  assert.equal(f.session.collectedInformation.analyze_repair_images.advice.cases[0].id, 'ac-water');
  f.session.conversation.push({ role: 'user', content: 'Một yêu cầu mới không có ảnh' });
  await assert.rejects(tool.execute(f.context, { description: 'Xem ảnh cho yêu cầu mới' }), /Vui lòng đính kèm ảnh/);
  await assert.rejects(tool.execute(f.context, { description, customerAttachments: [] }), /Vui lòng đính kèm ảnh/);
  await assert.rejects(tool.execute(f.context, { description, customerAttachments: ['https://example.com/anh-khac.png'] }), /Ảnh chưa được tải lên/);
  assert.equal(reads.length, 2);
});

for (const scenario of ['phuc-hoi', 'van-qua-tai', 'cam-truy-cap', 'huy-khi-cho', '429-ngan', '429-dai', 'mat-ket-noi', 'da-tra-bao-gia']) test(`Graph xử lý lỗi model có giới hạn và giữ yêu cầu gốc (${scenario})`, async () => {
  const waits = [], requests = [];
  const controller = new AbortController();
  const load = loader({
    '/logger': { createLogger: () => ({ warn() {} }) },
    '/agentBooking.service': { AgentBookingService: {} }, '/agentAddress.service': {},
    '/agentPayment.service': { agentPaymentResultSchema: z.object({}) },
    'node:timers/promises': { setTimeout: async milliseconds => {
      waits.push(milliseconds);
      if (scenario === 'huy-khi-cho') { controller.abort(); throw new Error('Đã hủy lượt thử nghiệm'); }
    } },
  });
  const { AgentLoop } = load('ai/agent/agent-loop.service.ts');
  const { AgentModelWorkflow } = load('ai/agent/model-workflow.ts');
  const { ProviderHttpError } = load('ai/llm/providers/provider-http.ts');
  const { ToolRegistry } = load('ai/tools/tool-registry.ts');
  const { runCustomerModelGraph } = load('ai/graphs/customer-model.graph.ts');
  const f = fixture();
  const image = 'https://example.com/dieu-hoa.png';
  const message = 'Điều hòa nhà tôi bị rò nước, có cách xử lý không?';
  f.context.signal = controller.signal;
  f.session.activeRequest.input = { requestId: f.session.activeRequest.requestId, message, customerAttachments: [image] };
  f.session.conversation.push({ id: 'tin-goc', role: 'user', content: message, customerAttachments: [image] });
  const registry = new ToolRegistry().register({ name: 'get_booking_quotation', inputSchema: z.object({}), roles: ['CUSTOMER'],
    requiresConfirmation: false, mutates: false, execute: async () => ({ amount: 500000 }),
    reply: () => ({ state: 'WAITING_USER_INPUT', message: 'Báo giá hiện tại là 500.000đ.' }) });
  const loop = new AgentLoop({ generate: async request => {
    requests.push(request);
    if ((scenario === 'phuc-hoi' && requests.length === 3)
      || (['429-ngan', 'mat-ket-noi'].includes(scenario) && requests.length === 2)) {
      return { type: 'FINAL', message: 'Đã đọc được yêu cầu của bạn.' };
    }
    if (scenario === 'da-tra-bao-gia' && requests.length === 1) return { type: 'TOOL_CALL', tool: 'get_booking_quotation', arguments: {} };
    if (scenario === '429-ngan') throw new ProviderHttpError(429, undefined, undefined, 1200);
    if (['429-dai', 'da-tra-bao-gia'].includes(scenario)) throw new ProviderHttpError(429, undefined, undefined, 10000);
    if (scenario === 'mat-ket-noi') throw new TypeError('fetch failed');
    throw new ProviderHttpError(scenario === 'cam-truy-cap' ? 403 : 503);
  } }, registry, { maxIterations: 8, timeoutMs: 20000, systemPrompt: '' }, undefined, runCustomerModelGraph);
  if (scenario !== 'da-tra-bao-gia') loop.execute = async () => assert.fail('Thử lại model không thực thi công cụ nghiệp vụ');
  const workflow = new AgentModelWorkflow(loop, f.session, f.context, async () => {}, true);
  await runCustomerModelGraph(workflow);
  const expectedCalls = ['phuc-hoi', 'van-qua-tai'].includes(scenario) ? 3
    : ['429-ngan', 'mat-ket-noi', 'da-tra-bao-gia'].includes(scenario) ? 2 : 1;
  assert.equal(requests.length, expectedCalls);
  assert.equal(waits.length, ['cam-truy-cap', '429-dai', 'da-tra-bao-gia'].includes(scenario) ? 0
    : ['huy-khi-cho', '429-ngan', 'mat-ket-noi'].includes(scenario) ? 1 : 2);
  for (const [index, milliseconds] of waits.entries()) {
    const base = scenario === '429-ngan' ? 1200 : 1000 * 2 ** index;
    assert.ok(milliseconds >= base && milliseconds < base + 250);
  }
  assert.equal(workflow.frame.iteration, scenario === 'da-tra-bao-gia' ? 2 : 1);
  assert.equal(f.session.state, ['phuc-hoi', '429-ngan', 'mat-ket-noi'].includes(scenario) ? 'COMPLETED'
    : scenario === 'da-tra-bao-gia' ? 'WAITING_USER_INPUT' : 'FAILED');
  const paused = ['van-qua-tai', 'huy-khi-cho', '429-dai'].includes(scenario);
  assert.equal(Boolean(workflow.frame.waitingForModelRetry), paused);
  if (paused) assert.equal(f.session.conversation.at(-1).role, 'user');
  if (scenario === 'da-tra-bao-gia') assert.equal(f.session.conversation.at(-1).content, 'Báo giá hiện tại là 500.000đ.');
  for (const request of requests) {
    const original = request.conversation.find(item => item.id === 'tin-goc');
    assert.equal(original.content, message);
    assert.deepEqual([...original.customerAttachments], [image]);
  }
});

for (const Provider of [OpenAIProvider, GeminiProvider]) for (const graph of [false, true]) for (const lost of [false, true]) test(`Hai đơn xác nhận riêng, phát lại, từ chối, form cũ và đối soát (${Provider.name}, ${graph ? 'graph' : 'legacy'}, ${lost ? 'mất kết quả' : 'bình thường'})`, async ({ mock }) => {
  const f = fixture(), writes = [], version = 'a'.repeat(64);
  const booking = { service: async () => ({ id: serviceId, name: 'Vệ sinh điều hòa', serviceType: 'fixed_price', fixedPrice: 100000, requiresOptionSelection: false, options: [] }),
    addresses: async () => [{ id: addressId, fullAddress: '12 Lê Lợi', ward: 'Phường A', province: 'Đà Nẵng', isDefault: true }],
    search: async () => [], vouchers: async () => [], price: async () => ({ amount: 100000 }),
    preview: async (_user, args) => ({ ...args, amount: 100000, addressVersion: 'v1', title: 'Đặt dịch vụ', policyVersion: version, serviceType: 'fixed_price' }),
    create: async (_user, args) => { writes.push(args); if (lost && writes.length === 1) throw Error('Mất phản hồi sau khi ghi đơn'); return result(writes.length); },
    reconcileBooking: async () => result(1) };
  function result(number) { const args = writes[number - 1]; return { orderId: String(number).padStart(24, '0'), orderCode: `ORD-${number}`, orderType: args.orderType, bookingStatus: 'created', paymentMethod: args.paymentMethod }; }
  const load = loader({ '/agentBooking.service': { AgentBookingService: booking }, '/agentAddress.service': {},
    '/agentPayment.service': { AgentPaymentService: {}, agentPaymentResultSchema: z.object({ orderId: z.string(), status: z.string(), message: z.string() }) },
    '/agentOrderProgress.service': { combineAgentBookingPayment: async () => {} },
    '/agentAssignedProvider.service': { agentAssignedProviderSchema: z.object({ orderId: z.string() }) },
    '/agentFeedback.service': { agentFeedbackSchema: z.object({}) }, '/bookingPolicy.service': { getCustomerBookingPolicies: async () => ({ version }) } });
  const { AgentLoop } = load('ai/agent/agent-loop.service.ts'), { AgentService } = load('ai/agent/agent.service.ts');
  const { ToolRegistry } = load('ai/tools/tool-registry.ts');
  const registry = new ToolRegistry().register(load('ai/tools/implementations/booking-plan.tool.ts').bookingPlanTool)
    .register(load('ai/tools/implementations/update-booking-draft.tool.ts').createUpdateBookingDraftTool(booking))
    .register(load('ai/tools/implementations/create-booking.tool.ts').createBookingTool);
  const list = items(); list[1].seed = { ...list[0].seed, recipientName: 'Trần Bình', recipientPhone: '0987654321', quantity: 1 };
  const responses = [{ type: 'TOOL_CALL', tool: 'manage_booking_plan', arguments: { action: 'create', items: list } },
    ...Array.from({ length: 5 }, () => ({ type: 'TOOL_CALL', tool: 'update_booking_draft', arguments: {} }))];
  mock.method(globalThis, 'fetch', async (url, options) => {
    const next = responses.shift();
    assert.ok(next, 'Không được gọi thêm model ngoài các bước đã dự kiến.');
    const body = JSON.parse(options.body);
    if (Provider === GeminiProvider) {
      assert.match(url, /generativelanguage\.googleapis\.com/);
      assert.ok(body.tools[0].functionDeclarations.some((tool) => tool.name === next.tool));
      return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{
        functionCall: { name: next.tool, args: next.arguments },
      }] } }] });
    }
    assert.match(url, /api\.openai\.com/);
    assert.ok(body.tools.some((tool) => tool.function.name === next.tool));
    return Response.json({ choices: [{ finish_reason: 'tool_calls', message: { tool_calls: [{
      type: 'function', function: { name: next.tool, arguments: JSON.stringify(next.arguments) },
    }] } }] });
  });
  let dispatcher;
  if (graph) {
    const records = new Map();
    const ledger = { find: async key => records.get(JSON.stringify(key)), reserve: async identity => {
      const key = JSON.stringify(identity), old = records.get(key), record = old ?? { ...identity, status: 'EXECUTING', startedAt: new Date().toISOString() };
      records.set(key, record); return { record, inserted: !old };
    }, settle: async (key, status, result) => { const id = JSON.stringify(key), record = { ...records.get(id), status, result }; records.set(id, record); return record; } };
    dispatcher = new (load('ai/runtime/action-graph-dispatcher.ts').ActionGraphDispatcher)(registry, ledger, async () => {});
  }
  const provider = new Provider({ apiKey: 'gia-lap', model: Provider === GeminiProvider ? 'gemini-3.5-flash-lite' : 'gpt-4.1-mini', temperature: 0.2, timeoutMs: 20000 });
  const loop = new AgentLoop(provider, registry, { maxIterations: 8, timeoutMs: 20000, systemPrompt: '' }, dispatcher,
    graph ? load('ai/graphs/customer-model.graph.ts').runCustomerModelGraph : undefined);
  f.session.activeRequest = null;
  const service = new AgentService({ acquire: async () => ({ session: f.session, lockId: 'khóa' }), save: async () => {}, release: async () => {} }, loop);
  const send = input => service.send(user, f.session.id, { requestId: randomUUID(), ...input });
  let view = await send({ message: 'Đặt vệ sinh máy lạnh và sửa ống nước theo hai yêu cầu riêng.' });
  assert.equal(writes.length, 0); assert.equal(view.pendingConfirmation.tool, 'create_booking');
  const first = { requestId: randomUUID(), confirmation: { actionId: view.pendingConfirmation.actionId, decision: 'CONFIRM', policyConsent: { accepted: true, version } } };
  view = await service.send(user, f.session.id, first); await service.send(user, f.session.id, first);
  if (lost) {
    assert.equal(view.requiresReconciliation, true); assert.equal(view.bookingPlan.items[0].status, 'active');
    view = await send({ message: 'Kiểm tra kết quả tạo đơn, không tạo lại.' });
    assert.equal(view.requiresReconciliation, false);
  }
  assert.equal(writes.length, 1); assert.equal(view.bookingPlan.items[0].status, 'created');
  const staleRevision = view.bookingDraft.revision;
  view = await send({ message: 'Tiếp tục việc thứ hai.', bookingAction: { type: 'plan', plan: { action: 'next', planId: view.bookingPlan.id, revision: view.bookingPlan.revision } } });
  assert.equal(writes.length, 1); assert.equal(view.pendingConfirmation.tool, 'create_booking');
  assert.equal(view.pendingConfirmation.preview.recipientName, 'Trần Bình');
  const oldAction = view.pendingConfirmation.actionId;
  view = await send({ message: 'Sửa từ form cũ.', bookingAction: { type: 'update', revision: staleRevision, patch: { recipientName: 'Tên Sai' } } });
  assert.equal(view.bookingDraft.values.recipientName, 'Trần Bình'); assert.equal(view.pendingConfirmation, null);
  view = await send({ message: 'Kiểm tra lại bản nháp.', bookingAction: { type: 'update', revision: view.bookingDraft.revision, patch: { mode: 'resume' } } });
  await assert.rejects(send({ confirmation: { actionId: oldAction, decision: 'CONFIRM', policyConsent: { accepted: true, version } } }));
  view = await send({ confirmation: { actionId: view.pendingConfirmation.actionId, decision: 'REJECT' } });
  assert.equal(writes.length, 1); assert.equal(view.bookingPlan.items[1].status, 'active');
  view = await send({ message: 'Đổi tên người nhận rồi tiếp tục.', bookingAction: { type: 'update', revision: view.bookingDraft.revision, patch: { recipientName: 'Trần Bình Mới' } } });
  view = await send({ confirmation: { actionId: view.pendingConfirmation.actionId, decision: 'CONFIRM', policyConsent: { accepted: true, version } } });
  assert.equal(writes.length, 2); assert.equal(writes[0].recipientName, 'Nguyễn An'); assert.equal(writes[1].recipientName, 'Trần Bình Mới');
  assert.equal(view.bookingPlan.items.filter(item => item.status === 'created').length, 2);
});
