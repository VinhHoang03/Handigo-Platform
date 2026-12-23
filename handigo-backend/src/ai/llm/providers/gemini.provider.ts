import { reportModelUsage } from "../model-usage";
import { z } from "zod";
import type { LLMProvider, LLMRequest, ProviderConfig } from "../llm.interface";
import { parseReply, postJson, requestContext } from "./provider-http";
import { nativeTools, nativeToolReply, NATIVE_TOOL_INSTRUCTION, NativeToolResponseError, sharedToolParameters } from "./native-tools";

export class GeminiProvider implements LLMProvider {
  constructor(private readonly config: ProviderConfig) {}
  async generate(request: LLMRequest) {
    const model = this.config.model.trim().replace(/^models\//, "");
    const data = await postJson(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      { "x-goog-api-key": this.config.apiKey }, {
        systemInstruction: { parts: [{ text: request.system + NATIVE_TOOL_INSTRUCTION }] },
        contents: [{ role: "user", parts: [{ text: requestContext(request) }] }],
        tools: [{ functionDeclarations: nativeTools(request).map((tool) => ({
          name: tool.name, description: tool.description, parametersJsonSchema: sharedToolParameters(tool.inputSchema),
        })) }],
        toolConfig: { functionCallingConfig: { mode: "ANY" } },
        generationConfig: { temperature: this.config.temperature, maxOutputTokens: 6000 },
      }, this.config, request.signal);
    reportModelUsage(request, "gemini", this.config.model, data);
    const parsed = z.object({ candidates: z.array(z.object({ finishReason: z.string(),
      content: z.object({ parts: z.array(z.object({ text: z.string().optional(), thought: z.boolean().optional(),
        functionCall: z.object({ name: z.string(), args: z.record(z.string(), z.unknown()).optional() }).optional() })) }),
    })).min(1) }).parse(data);
    const candidate = parsed.candidates[0];
    if (candidate.finishReason !== "STOP") throw new NativeToolResponseError("INCOMPLETE");
    const calls = candidate.content.parts.flatMap((part) => part.functionCall ? [part.functionCall] : []);
    if (calls.length === 1) return nativeToolReply(calls[0].name, calls[0].args ?? {});
    if (calls.length > 1) throw new NativeToolResponseError("MULTIPLE_CALLS");
    return parseReply(candidate.content.parts.filter((part) => !part.thought).map((part) => part.text ?? "").join(""));
  }
}
