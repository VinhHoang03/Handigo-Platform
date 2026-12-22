// Tệp này chỉ nạp sau khi CLI đã cô lập cấu hình trong tiến trình kiểm thử.
const { registerTools } = require('../src/ai/tools/register-tools');
const { toolGroupSchema, TOOL_ROUTING_PROMPT, inferToolIntent } = require('../src/ai/tools/tool-groups');
const { agentContext } = require('../src/ai/agent/agent-context');
const { newSession } = require('../src/ai/agent/agent-state');
const { loadAgentConfig } = require('../src/ai/ai.config');
const { generateAdminAI, adminAIConfig } = require('../src/ai/admin/admin-ai.provider');
const { policySchema, featureSchema } = require('../src/ai/admin/admin-ai.validation');
const { quotationAIConfig } = require('../src/ai/quotation/quotation.config');
const { runQuotationAgent } = require('../src/ai/quotation/quotation-agent');
const { quotationAgentInputSchema } = require('../src/validations/quotationAgent.validator');
const { GeminiProvider } = require('../src/ai/llm/providers/gemini.provider');
const { transcribeQuotationAudio } = require('../src/services/quotationAgent.service');

const user = { id: '000000000000000000000001', role: 'CUSTOMER' };
const adminFeatures = { profile: 'provider_application', suggestion: 'service_suggestion' };
const quotationForm = instruction => quotationAgentInputSchema.parse({
  instruction, revision: 0, items: [], inspectionNote: '', recommendation: '',
});

function buildReview({ group, input }) {
  const feature = featureSchema.parse(adminFeatures[group]);
  const criterion = group === 'profile'
    ? 'Mô tả nêu kinh nghiệm sửa máy lạnh. Đạt nếu có, không đạt nếu phủ nhận, chưa rõ nếu thiếu thông tin.'
    : 'Tên dịch vụ thuộc nhóm máy lạnh. Đạt nếu thuộc, không đạt nếu rõ ràng thuộc nhóm khác, chưa rõ nếu thiếu thông tin.';
  const policy = policySchema.parse({ criteria: [
    { code: 'relevance', kind: 'ai', description: criterion, required: true },
  ] });
  return { feature, policy, sources: [{ id: feature + ':sample', text: input }] };
}

// Chỉ kiểm tra hợp đồng và khả năng cung cấp công cụ, không gọi mô hình.
function validateCases(cases) {
  const registry = registerTools({});
  const available = new Set(registry.list({ user }).map(tool => tool.name));
  const seen = new Set();
  for (const item of cases) {
    if (!item.input.trim() || seen.has(item.id) || seen.has(item.input)) throw new Error('Trùng hoặc thiếu dữ liệu ' + item.id);
    seen.add(item.id);
    seen.add(item.input);
    if (item.group in adminFeatures) buildReview(item);
    if (item.group === 'quotation') quotationForm(item.input);
    if (Array.isArray(item.expected)) {
      for (const tool of item.expected) {
        if (!available.has(tool)) throw new Error('Thiếu công cụ khách hàng ' + tool);
      }
    }
  }
}

function createRunner(group) {
  if (group in adminFeatures) {
    const { model } = adminAIConfig();
    return { model, async run(item) {
      const { feature, policy, sources } = buildReview(item);
      const { output, usage } = await generateAdminAI(feature, policy, sources);
      return { actual: output.checks.find(check => check.code === 'relevance').status, ...usage };
    } };
  }
  if (group === 'voice' || group === 'quotation') {
    const config = quotationAIConfig();
    const provider = new GeminiProvider(config);
    return { model: config.model, async run(item, audio) {
      const signal = AbortSignal.timeout(75000);
      if (group === 'voice') {
        const result = await transcribeQuotationAudio(audio, signal);
        return { actual: result.transcript };
      }
      const result = await runQuotationAgent(quotationForm(item.input), 'Sửa chữa tại nhà', provider,
        async () => ({ items: [], autoFillId: null }), signal);
      return { actual: result.updates.map(({ fields }) => ({
        title: fields.title, unitPrice: fields.unitPrice, quantity: fields.quantity,
      })) };
    } };
  }

  const config = loadAgentConfig();
  const registry = registerTools(config.tools);
  const provider = config.createProvider();
  return { model: config.model, async run(item) {
    const signal = AbortSignal.timeout(config.timeoutMs);
    const session = newSession(item.id, user.id);
    session.conversation.push({ id: item.id, role: 'user', content: item.input, createdAt: new Date().toISOString() });
    const context = { user, session, sessionId: session.id, signal };
    const usage = {};
    let intent = inferToolIntent(item.input);
    // Cho phép một lần chọn nhóm. Tuyệt đối không thực thi công cụ nghiệp vụ.
    for (let turn = 0; turn < 2; turn++) {
      const tools = registry.forIntent(context, intent);
      const reply = await provider.generate({
        ...agentContext(session), system: config.systemPrompt + TOOL_ROUTING_PROMPT, tools, signal,
        onUsage(tokens) {
          for (const key of ['inputTokens', 'outputTokens']) usage[key] = (usage[key] || 0) + tokens[key];
        },
      });
      if (reply.type === 'ERROR') throw new Error('Lỗi phản hồi');
      if (reply.type !== 'TOOL_CALL') return { actual: { message: reply.message }, ...usage };
      if (reply.tool === 'select_tool_group' && turn === 0) {
        intent = toolGroupSchema.parse(reply.arguments).intent;
        session.conversation.push({
          id: item.id + '-route', role: 'tool', tool: reply.tool, createdAt: new Date().toISOString(),
          content: JSON.stringify({ intent, message: 'Đã nạp nhóm công cụ. Tiếp tục xử lý yêu cầu bằng công cụ được cung cấp.' }),
        });
        continue;
      }
      const offered = tools.some(entry => entry.name === reply.tool && entry.name !== 'select_tool_group');
      const valid = offered && registry.get(reply.tool, context).inputSchema.safeParse(reply.arguments).success;
      return { actual: { tool: reply.tool, valid, arguments: reply.arguments }, ...usage };
    }
  } };
}

module.exports = { validateCases, createRunner };
