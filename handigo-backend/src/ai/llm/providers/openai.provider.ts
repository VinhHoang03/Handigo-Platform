import { reportModelUsage } from "../model-usage";
import { z } from "zod";
import type { LLMProvider, LLMRequest, ProviderConfig } from "../llm.interface";
import { parseReply, postJson, requestContext } from "./provider-http";
import { nativeTools, nativeToolReply, NATIVE_TOOL_INSTRUCTION, NativeToolResponseError, sharedToolParameters } from "./native-tools";

export class OpenAIProvider implements LLMProvider {
  constructor(private readonly config: ProviderConfig) {}
  async generate(request: LLMRequest) {
    // Giữ temperature mặc định của API cho các dòng model suy luận.
    const useDefaultTemperature = /^(?:o\d+(?:-|$)|gpt-(?:[5-9]|[1-9]\d+)(?:[.-]|$))/.test(this.config.model);
    // Chat Completions yêu cầu tắt chế độ suy luận khi gọi công cụ từ GPT-5.4 trở đi.
    const toolsRequireNoReasoning = /^gpt-(?:5\.(?:[4-9]|[1-9]\d+)|[6-9]|[1-9]\d+)(?:[.-]|$)/.test(this.config.model);
    const data = await postJson("https://api.openai.com/v1/chat/completions",
      { Authorization: `Bearer ${this.config.apiKey}` }, {
        model: this.config.model, ...(useDefaultTemperature ? {} : { temperature: this.config.temperature }),
        ...(toolsRequireNoReasoning ? { reasoning_effort: "none" } : {}),
        max_completion_tokens: 3000, parallel_tool_calls: false, tool_choice: "required",
        tools: nativeTools(request).map((tool) => ({ type: "function", function: {
          name: tool.name, description: tool.description,
          parameters: sharedToolParameters(tool.inputSchema), strict: false,
        } })),
        messages: [{ role: "system", content: request.system + NATIVE_TOOL_INSTRUCTION }, { role: "user", content: requestContext(request) }],
      }, this.config, request.signal);
    reportModelUsage(request, "openai", this.config.model, data);
    const parsed = z.object({ choices: z.array(z.object({
      finish_reason: z.string(), message: z.object({ content: z.string().nullable().optional(),
        tool_calls: z.array(z.object({ type: z.literal("function"), function: z.object({ name: z.string(), arguments: z.string() }) })).optional() }),
    })).min(1) }).parse(data);
    const choice = parsed.choices[0];
    if ((choice.message.tool_calls?.length ?? 0) > 1) throw new NativeToolResponseError("MULTIPLE_CALLS");
    if (choice.finish_reason === "tool_calls" && choice.message.tool_calls?.length === 1) {
      const call = choice.message.tool_calls[0].function;
      return nativeToolReply(call.name, JSON.parse(call.arguments));
    }
    if (choice.finish_reason !== "stop" || choice.message.tool_calls?.length) throw new NativeToolResponseError("INCOMPLETE");
    return parseReply(choice.message.content ?? "");
  }
}
