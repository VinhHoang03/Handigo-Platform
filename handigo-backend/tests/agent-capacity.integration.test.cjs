const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require(path.join(process.env.AGENT_CUSTOMER_TEST_RUNTIME ||
  path.join(os.tmpdir(), 'handigo-agent-customer-test-runtime'), 'node_modules/mongodb-memory-server'));
const capacityPath = require.resolve('../dist/ai/runtime/customer-ai-capacity');
const { withCustomerAiCapacity: run, limitCustomerModel } = require(capacityPath);
const { ProviderHttpError, providerRetryAfterMs } = require('../dist/ai/llm/providers/provider-http');

let mongo;
before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: 'handigo_agent_capacity_test' });
});
after(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

const limits = {
  AI_AGENT_MAX_CONCURRENT: '3', AI_AGENT_REQUESTS_PER_MINUTE: '90',
  AI_AGENT_TOKENS_PER_MINUTE: '10000', AI_AGENT_TOKENS_PER_DAY: '50000',
  AI_AGENT_QUEUE_SIZE: '24', AI_AGENT_QUEUE_WAIT_MS: '450',
};
const signal = () => new AbortController().signal;
const limited = { status: 429 };
const collection = () => mongoose.connection.db.collection('ai_customer_provider_capacity');

test('100 yêu cầu qua hai bộ điều tiết dùng chung MongoDB, xử lý theo chỗ trống và giới hạn số lượt chờ', async (t) => {
  delete require.cache[capacityPath];
  const secondRun = require(capacityPath).withCustomerAiCapacity;
  const provider = randomUUID();
  let active = 0;
  let peak = 0;
  const task = async (reportUsage) => {
    peak = Math.max(peak, ++active);
    await delay(65);
    active--;
    reportUsage(18);
    return 'Đã trả lời';
  };
  const result = await Promise.allSettled(Array.from({ length: 100 }, (_, index) =>
    (index % 2 === 0 ? run : secondRun)(provider, 100, 2000, signal(), task, limits)));
  const succeeded = result.filter((item) => item.status === 'fulfilled').length;
  assert.equal(peak, 3);
  assert.ok(succeeded > 3 && succeeded < 100);
  assert.ok(result.every((item) => item.status === 'fulfilled' || item.reason.status === 429));
  assert.equal((await collection().findOne({ _id: provider })).dayTokens, succeeded * 18);
  t.diagnostic(`Đồng thời cao nhất ${peak}; phục vụ ${succeeded}, chuyển sang thử lại ${100 - succeeded}.`);
});

test('Token thực hoàn lại phần dự trữ, chỉ chặn đúng ngân sách phút hoặc ngày', async () => {
  for (const [budget, other] of [['MINUTE', 'DAY'], ['DAY', 'MINUTE']]) {
    const provider = randomUUID();
    const config = { ...limits, [`AI_AGENT_TOKENS_PER_${budget}`]: '100', [`AI_AGENT_TOKENS_PER_${other}`]: '1000',
      AI_AGENT_QUEUE_WAIT_MS: '0' };
    await run(provider, 75, 1500, signal(), async (usage) => usage(30), config);
    await run(provider, 70, 1500, signal(), async (usage) => usage(65), config);
    await assert.rejects(run(provider, 6, 1500, signal(), async () => assert.fail('Đã vượt ngân sách'), config), limited);
    assert.equal((await collection().findOne({ _id: provider })).dayTokens, 95);
  }
});

test('Khi thiếu số liệu, giữ token dự trữ và giải phóng chỗ chạy. RPM vẫn tính lượt đã chạy', async () => {
  const provider = randomUUID();
  const config = { ...limits, AI_AGENT_REQUESTS_PER_MINUTE: '1', AI_AGENT_QUEUE_WAIT_MS: '0' };
  await assert.rejects(run(provider, 75, 1000, signal(), async () => { throw new Error('Lỗi kết nối'); }, config), /Lỗi kết nối/);
  let state = await collection().findOne({ _id: provider });
  assert.equal(state.dayTokens, 75);
  assert.equal(state.requests[0].activeUntil, 0);
  await assert.rejects(run(provider, 10, 1000, signal(), async () => assert.fail('Đã vượt số lượt'), config), limited);
  await collection().updateOne({ _id: provider }, { $set: { 'requests.0.expiresAt': 0 } });
  await run(provider, 10, 1000, signal(), async (usage) => usage(5), config);
  state = await collection().findOne({ _id: provider });
  assert.equal(state.dayTokens, 80);
  assert.equal(state.requests.length, 1);
});

test('Nhà cung cấp trả 429 khiến các lượt mới chờ theo Retry-After rồi được phục vụ lại', async () => {
  const provider = randomUUID();
  const config = { ...limits, AI_AGENT_QUEUE_WAIT_MS: '0' };
  const retryAfter = providerRetryAfterMs('1');
  const startedAt = Date.now();
  await assert.rejects(run(provider, 50, 2000, signal(),
    async () => { throw new ProviderHttpError(429, undefined, undefined, retryAfter); }, config), limited);
  assert.ok((await collection().findOne({ _id: provider })).blockedUntil >= startedAt + retryAfter);
  await assert.rejects(run(provider, 50, 2000, signal(), async () => assert.fail('Nhà cung cấp đang yêu cầu tạm dừng'), config), limited);
  await delay(retryAfter + 50);
  assert.equal(await run(provider, 50, 2000, signal(), async () => 'Đã phục vụ lại', config), 'Đã phục vụ lại');
});

test('Hủy lượt đang chờ không gọi nhà cung cấp, kết thúc lượt trước thì lượt sau vẫn vào được', async () => {
  const provider = randomUUID();
  const config = { ...limits, AI_AGENT_MAX_CONCURRENT: '1' };
  let release;
  let started;
  const holding = new Promise((resolve) => { release = resolve; });
  const ready = new Promise((resolve) => { started = resolve; });
  const first = run(provider, 50, 2000, signal(), async () => { started(); await holding; }, config);
  const controller = new AbortController();
  try {
    await ready;
    const pending = run(provider, 50, 2000, controller.signal, async () => assert.fail('Yêu cầu đã hủy'), config);
    controller.abort();
    await assert.rejects(pending, { name: 'AbortError' });
  } finally {
    release();
    await first;
  }
  await run(provider, 50, 2000, signal(), async (usage) => usage(1), config);
});

test('Bọc model vẫn truyền số liệu token tới trình đo hiện có', async () => {
  const provider = randomUUID();
  const usage = { provider: 'gemini', model: 'thu-nghiem', inputTokens: 31, outputTokens: 9, cachedInputTokens: 4, cacheWriteTokens: 0 };
  const model = limitCustomerModel({ async generate(request) {
    request.onUsage(usage);
    return { type: 'FINAL', message: 'Đã trả lời' };
  } }, provider, 100, 1000, limits);
  let observed;
  const result = await model.generate({ onUsage: (value) => { observed = value; }, signal: signal(),
    system: 'Thử nghiệm', goal: 'Thử nghiệm', conversation: [], tools: [] });
  assert.equal(result.type, 'FINAL');
  assert.deepEqual(observed, usage);
  assert.equal((await collection().findOne({ _id: provider })).dayTokens, 40);
});

test('Cấu hình agent sử dụng giới hạn chung cho lượt Gemini và dùng lại được sau 429', async (t) => {
  const { loadAgentConfig } = require('../dist/ai/ai.config');
  const provider = loadAgentConfig({ ...limits, AI_AGENT_TOKENS_PER_MINUTE: '250000', AI_AGENT_TOKENS_PER_DAY: '500000',
    AI_AGENT_QUEUE_WAIT_MS: '0', GEMINI_API_KEY: 'gia-lap' }).createProvider();
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    calls++;
    if (calls === 1) return new Response('{}', { status: 429, headers: { 'Retry-After': '1' } });
    return Response.json({
      candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"type":"FINAL","message":"Đã phục vụ lại"}' }] } }],
      usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 15 },
    });
  });
  const request = { system: 'Thử nghiệm', goal: 'Thử nghiệm', conversation: [], tools: [], signal: signal() };
  await assert.rejects(provider.generate(request), limited);
  await assert.rejects(provider.generate(request), limited);
  assert.equal(calls, 1);
  await delay(1050);
  assert.equal((await provider.generate(request)).message, 'Đã phục vụ lại');
  assert.equal(calls, 2);
});

test('Embedding truy vấn dùng hạn mức chung; tác vụ nhập tài liệu chạy theo luồng riêng', async () => {
  const { createEmbeddingProvider } = require('../dist/ai/knowledge/embeddings/embedding-provider');
  let calls = 0;
  const config = { provider: 'openai', model: 'thu-nghiem', generation: 'test', dimensions: 2, timeoutMs: 2000 };
  const provider = createEmbeddingProvider(config, { ...limits, OPENAI_API_KEY: 'gia-lap',
    AI_AGENT_REQUESTS_PER_MINUTE: '1', AI_AGENT_QUEUE_WAIT_MS: '0' }, async () => {
    calls++;
    return Response.json({ data: [{ index: 0, embedding: [3, 4] }], usage: { total_tokens: 3 } });
  });
  assert.deepEqual(await provider.embed(['Kiểm thử'], 'query', signal()), [[0.6, 0.8]]);
  await assert.rejects(provider.embed(['Truy vấn thứ hai'], 'query', signal()), limited);
  assert.deepEqual(await provider.embed(['Đoạn nhập kho'], 'document', signal()), [[0.6, 0.8]]);
  assert.equal(calls, 2);
  assert.equal((await collection().findOne({ _id: 'openai' })).dayTokens, 3);
});
