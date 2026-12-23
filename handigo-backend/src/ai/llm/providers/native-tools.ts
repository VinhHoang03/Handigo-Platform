import { z } from "zod";
import { choiceGroupsSchema, llmResponseSchema, type LLMRequest } from "../llm.interface";

const toolSchema = z.object({ name: z.string(), description: z.string(), inputSchema: z.record(z.string(), z.unknown()) });
const responseSchema = z.object({ type: z.enum(["MESSAGE", "FINAL", "ERROR"]), message: z.string().min(1).max(6000),
  choiceGroups: choiceGroupsSchema.optional() }).strict();

export class NativeToolResponseError extends Error {
  constructor(readonly reason: "INCOMPLETE" | "MULTIPLE_CALLS") {
    super(reason === "MULTIPLE_CALLS" ? "AI cần gọi một công cụ mỗi lần." : "Phản hồi AI chưa hoàn tất.");
  }
}

type JsonSchema = Record<string, unknown>;

// Gộp các nhánh thành một object cho provider. Zod vẫn kiểm tra tham số theo từng nhánh khi chạy công cụ.
function objectToolParameters(schema: JsonSchema): JsonSchema {
  const variants = (Array.isArray(schema.oneOf) ? schema.oneOf : Array.isArray(schema.anyOf) ? schema.anyOf : undefined) as JsonSchema[] | undefined;
  if (schema.type === "object" || !variants?.length || !variants.every((item) => item.type === "object")) return schema;
  const properties: Record<string, JsonSchema> = {};
  const discriminators: Record<string, unknown[]> = {};
  for (const variant of variants) {
    for (const [name, child] of Object.entries((variant.properties ?? {}) as Record<string, JsonSchema>)) {
      const values = child.const !== undefined ? [child.const] : Array.isArray(child.enum) ? child.enum : undefined;
      if (values && child.type === "string") {
        discriminators[name] = [...new Set([...(discriminators[name] ?? []), ...values])];
        properties[name] = { type: "string", enum: discriminators[name] };
      } else properties[name] ??= child;
    }
  }
  const required = variants.map((variant) => (variant.required ?? []) as string[]).reduce((left, right) => left.filter((key) => right.includes(key)));
  const { oneOf: _oneOf, anyOf: _anyOf, ...rest } = schema;
  return { ...rest, type: "object", properties, required };
}

const serverValidatedConstraints = new Set(["pattern", "format", "minimum", "maximum", "exclusiveMinimum",
  "exclusiveMaximum", "multipleOf", "minItems", "maxItems", "uniqueItems", "minLength", "maxLength", "default"]);

// Dùng cùng cấu trúc công cụ cho OpenAI và Gemini. Các giới hạn chi tiết do Zod kiểm tra trước khi thực thi.
export function sharedToolParameters(schema: JsonSchema): JsonSchema {
  return modelToolSchema({ type: "object", ...objectToolParameters(schema) });
}

function modelToolSchema(schema: JsonSchema): JsonSchema {
  return Object.fromEntries(Object.entries(schema).filter(([key]) => !serverValidatedConstraints.has(key)).map(([key, value]) => {
    if (["properties", "$defs", "definitions"].includes(key) && value && typeof value === "object") {
      return [key, Object.fromEntries(Object.entries(value).map(([name, child]) => [name, modelToolSchema(child)]))];
    }
    if (["anyOf", "oneOf", "allOf", "prefixItems"].includes(key) && Array.isArray(value)) {
      return [key, value.map((child) => modelToolSchema(child))];
    }
    if (["items", "additionalProperties"].includes(key) && value && typeof value === "object" && !Array.isArray(value)) {
      return [key, modelToolSchema(value as JsonSchema)];
    }
    return [key, value];
  }));
}

export function nativeTools(request: LLMRequest) {
  const tools = request.tools.map((tool) => toolSchema.parse(tool));
  return [...tools, { name: "respond_to_customer", description: "Trả lời khách hoặc hỏi bổ sung khi không cần gọi công cụ khác. Không thông báo tạo đơn/thanh toán thành công nếu chưa có kết quả công cụ xác thực.",
    inputSchema: z.toJSONSchema(responseSchema, { io: "input" }) }].map((tool) => {
    const { $schema: _schema, ...inputSchema } = tool.inputSchema;
    return { ...tool, inputSchema };
  });
}

export function nativeToolReply(name: string, args: unknown) {
  if (name === "respond_to_customer") {
    const response = responseSchema.parse(args);
    if (response.type === "FINAL" && response.choiceGroups?.length) {
      return llmResponseSchema.parse({ ...response, type: "MESSAGE" });
    }
    return llmResponseSchema.parse(response.type === "MESSAGE" ? response : { type: response.type, message: response.message });
  }
  return llmResponseSchema.parse({ type: "TOOL_CALL", tool: name, arguments: args });
}

export const NATIVE_TOOL_INSTRUCTION = "\nSử dụng function/tool calling được cung cấp để thực hiện bước tiếp theo. Gọi respond_to_customer khi trả lời khách. Chỉ gọi một công cụ mỗi lần. Kết quả công cụ và bản nháp đã được cung cấp trong ngữ cảnh; không lặp hành động thành công.";

export const NATIVE_TOOL_REPAIR_INSTRUCTION = "\nPhản hồi trước chưa hợp lệ. Hãy gọi đúng một công cụ đã được cung cấp, với tham số là một object đúng schema. Khi cần trả lời khách, gọi respond_to_customer với message. Dùng type MESSAGE nếu cần khách chọn; choiceGroups tối đa 6 nhóm và mỗi nhóm có 1–12 lựa chọn dạng chuỗi. Không trả JSON dạng văn bản thay cho lời gọi công cụ.";
