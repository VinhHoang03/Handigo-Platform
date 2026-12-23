const assert = require('node:assert/strict');
const { test } = require('node:test');
const { z } = require('zod');
require('ts-node').register({ transpileOnly: true, project: require.resolve('../tsconfig.json') });

const { bookingPlanTool } = require('../src/ai/tools/implementations/booking-plan.tool');
const { selectToolGroup } = require('../src/ai/tools/tool-groups');
const { OpenAIProvider } = require('../src/ai/llm/providers/openai.provider');
const { GeminiProvider } = require('../src/ai/llm/providers/gemini.provider');
const { bookingDraftPatchSchema } = require('../src/ai/agent/booking-draft');
const { loadAgentConfig } = require('../src/ai/ai.config');

test('Booking chọn model OpenAI từ biến AI_AGENT_MODEL', () => {
  const env = { AI_AGENT_PROVIDER: 'openai', OPENAI_API_KEY: 'gia-lap', AI_CHAT_MODEL: 'gemini-gia-lap' };
  assert.throws(() => loadAgentConfig(env), { statusCode: 503 });
  for (const model of ['gpt-4.1-mini', 'gpt-5.6-luna', 'gpt-6-luna']) {
    assert.equal(loadAgentConfig({ ...env, AI_AGENT_MODEL: model }).model, model);
  }
  assert.equal(loadAgentConfig({ ...env, AI_AGENT_PROVIDER: 'gemini', GEMINI_API_KEY: 'gia-lap' }).model, 'gemini-gia-lap');
});

for (const model of ['gpt-5.4-mini', 'gpt-5.6-luna', 'gpt-6-luna']) test(`OpenAI gửi schema object và tắt suy luận khi gọi công cụ với ${model}`, async ({ mock }) => {
  const bookingPlan = {
    name: bookingPlanTool.name,
    description: bookingPlanTool.description,
    inputSchema: z.toJSONSchema(bookingPlanTool.inputSchema, { io: 'input' }),
  };
  assert.ok(bookingPlan.inputSchema.oneOf ?? bookingPlan.inputSchema.anyOf);

  const fetch = mock.method(globalThis, 'fetch', async (_url, options) => {
    const body = JSON.parse(options.body);
    assert.equal(body.model, model);
    assert.equal(body.reasoning_effort, 'none');
    assert.equal(body.tool_choice, 'required');
    assert.equal(Object.hasOwn(body, 'temperature'), false);
    const tools = body.tools.map((tool) => tool.function);
    for (const tool of tools) {
      assert.equal(tool.parameters.type, 'object');
      for (const keyword of ['oneOf', 'anyOf', 'allOf', 'enum', 'const', 'not']) {
        assert.equal(Object.hasOwn(tool.parameters, keyword), false, `${tool.name} chứa ${keyword} ở cấp gốc`);
      }
    }
    const plan = tools.find((tool) => tool.name === bookingPlan.name);
    if (plan) {
      assert.deepEqual(plan.parameters.required, ['action']);
      assert.deepEqual(plan.parameters.properties.action.enum, [
        'view', 'create', 'append', 'edit', 'next', 'skip', 'defer', 'pause', 'resume', 'cancel',
      ]);
      assert.equal(plan.parameters.properties.items.type, 'array');
      assert.equal(plan.parameters.properties.planId.type, 'string');
    }
    const name = plan ? bookingPlan.name : selectToolGroup.name;
    const args = plan ? { action: 'view' } : { intent: 'booking' };
    return Response.json({ choices: [{ finish_reason: 'tool_calls', message: {
      tool_calls: [{ type: 'function', function: { name, arguments: JSON.stringify(args) } }],
    } }] });
  });

  const provider = new OpenAIProvider({ apiKey: 'gia-lap', model, temperature: 0.2, timeoutMs: 2000 });
  const request = { system: '', goal: '', conversation: [], signal: new AbortController().signal };
  const selection = await provider.generate({ ...request, tools: [selectToolGroup] });
  assert.deepEqual(selection, { type: 'TOOL_CALL', tool: selectToolGroup.name, arguments: { intent: 'booking' } });

  const reply = await provider.generate({ ...request, tools: [selectToolGroup, bookingPlan] });
  assert.equal(reply.tool, bookingPlan.name);
  assert.deepEqual(bookingPlanTool.inputSchema.parse(reply.arguments), { action: 'view' });
  assert.equal(bookingPlanTool.inputSchema.safeParse({ action: 'create' }).success, false);
  assert.equal(fetch.mock.callCount(), 2);
});

test('Gemini và OpenAI gửi cùng schema và giải mã cùng lời gọi cập nhật bản nháp', async ({ mock }) => {
  const schemas = [];
  const name = 'update_booking_draft';
  const args = { quantity: 2, paymentMethod: 'cash' };
  mock.method(globalThis, 'fetch', async (url, options) => {
    const body = JSON.parse(options.body);
    if (url.includes('generativelanguage.googleapis.com')) {
      schemas.push(body.tools[0].functionDeclarations.map(({ name, description, parametersJsonSchema }) => ({
        name, description, parameters: parametersJsonSchema,
      })));
      return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ functionCall: { name, args } }] } }] });
    }
    assert.equal(body.temperature, 0.2);
    assert.equal(Object.hasOwn(body, 'reasoning_effort'), false);
    schemas.push(body.tools.map(({ function: { name, description, parameters } }) => ({ name, description, parameters })));
    return Response.json({ choices: [{ finish_reason: 'tool_calls', message: {
      tool_calls: [{ type: 'function', function: { name, arguments: JSON.stringify(args) } }],
    } }] });
  });
  const config = { apiKey: 'gia-lap', temperature: 0.2, timeoutMs: 2000 };
  const request = { system: '', goal: '', conversation: [], signal: new AbortController().signal, tools: [
    { name, description: 'Cập nhật bản nháp', inputSchema: z.toJSONSchema(bookingDraftPatchSchema, { io: 'input' }) },
    { name: bookingPlanTool.name, description: bookingPlanTool.description, inputSchema: z.toJSONSchema(bookingPlanTool.inputSchema, { io: 'input' }) },
    selectToolGroup,
  ] };
  const openai = await new OpenAIProvider({ ...config, model: 'gpt-4.1-mini' }).generate(request);
  const gemini = await new GeminiProvider({ ...config, model: 'gemini-3.5-flash-lite' }).generate(request);
  assert.deepEqual(schemas[0], schemas[1]);
  assert.deepEqual(openai, gemini);
  assert.deepEqual(bookingDraftPatchSchema.parse(openai.arguments), { mode: 'update', ...args });
  assert.equal(bookingDraftPatchSchema.safeParse({ quantity: 0 }).success, false);
});

test('Hai provider từ chối nhiều lệnh và giữ lựa chọn khi model trả FINAL', async ({ mock }) => {
  const choices = [{ label: 'Giờ hẹn', options: ['09:00', '10:00'] }];
  const args = { type: 'FINAL', message: 'Bạn chọn giờ phù hợp nhé.', choiceGroups: choices };
  const calls = [{ name: 'respond_to_customer', args }];
  let count = 2;
  mock.method(globalThis, 'fetch', async (url) => {
    const selected = Array.from({ length: count }, () => calls[0]);
    if (url.includes('generativelanguage.googleapis.com')) {
      return Response.json({ candidates: [{ finishReason: count ? 'STOP' : 'MAX_TOKENS', content: {
        parts: selected.map((functionCall) => ({ functionCall })),
      } }] });
    }
    return Response.json({ choices: [{ finish_reason: count ? 'tool_calls' : 'length', message: {
      tool_calls: selected.map(({ name, args }) => ({ type: 'function', function: { name, arguments: JSON.stringify(args) } })),
    } }] });
  });
  const config = { apiKey: 'gia-lap', temperature: 0.2, timeoutMs: 2000 };
  const request = { system: '', goal: '', conversation: [], tools: [], signal: new AbortController().signal };
  const providers = [new OpenAIProvider({ ...config, model: 'gpt-4.1-mini' }), new GeminiProvider({ ...config, model: 'gemini-3.5-flash-lite' })];
  for (const provider of providers) await assert.rejects(provider.generate(request), { reason: 'MULTIPLE_CALLS' });
  count = 0;
  for (const provider of providers) await assert.rejects(provider.generate(request), { reason: 'INCOMPLETE' });
  count = 1;
  for (const provider of providers) assert.deepEqual(await provider.generate(request), {
    type: 'MESSAGE', message: args.message, choiceGroups: [{ ...choices[0], multiple: false }],
  });
});
