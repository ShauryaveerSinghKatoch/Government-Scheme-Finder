import "server-only";
import OpenAI, {
  APIConnectionError, APIError, AuthenticationError, BadRequestError, PermissionDeniedError, RateLimitError,
} from "openai";
import { zodResponseFormat } from "openai/helpers/zod";
import type { ChatCompletionCreateParamsNonStreaming } from "openai/resources/chat/completions";
import type { z } from "zod";
import { env } from "@/lib/server/env";
import { AppError } from "@/lib/server/errors";

const TEMPERATURE = 0.1;

let cached: { key: string; client: OpenAI } | undefined;

/** The SDK retries connection errors, 408, 409, 429 and 5xx with exponential backoff. */
export function getOpenAI(): OpenAI {
  const key = env.openaiApiKey;
  if (!key) throw new AppError("NOT_CONFIGURED", "OPENAI_API_KEY is not set");
  if (cached?.key !== key) cached = { key, client: new OpenAI({ apiKey: key, timeout: 20_000, maxRetries: 2 }) };
  return cached!.client;
}

export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof AuthenticationError || error instanceof PermissionDeniedError) {
    return new AppError("NOT_CONFIGURED", `OpenAI ${error.status}`);
  }
  if (error instanceof RateLimitError) return new AppError("SERVICE_BUSY", `OpenAI 429 ${error.code ?? ""}`.trim(), 20);
  // Covers timeouts, which extend APIConnectionError.
  if (error instanceof APIConnectionError) return new AppError("SERVICE_BUSY", error.name, 5);
  // `message` is left out because it can echo part of the request.
  if (error instanceof APIError) return new AppError("SERVICE_BUSY", `OpenAI ${error.status} ${error.code ?? ""}`.trim(), 5);
  return new AppError("INTERNAL", error instanceof Error ? error.name : "unknown");
}

/** Optional parameters this model has rejected, so later calls leave them out straight away. */
const rejected = new Set<string>();

/** One Structured Outputs call. The result is always validated against `schema` again. */
export async function completeStructured<T extends z.ZodType>(options: {
  schema: T;
  name: string;
  system: string;
  user: string;
  maxTokens: number;
}): Promise<z.output<T>> {
  const client = getOpenAI();
  const model = env.openaiModel;
  if (!model) throw new AppError("NOT_CONFIGURED", "OPENAI_MODEL is not set");

  const create = async () => {
    const params: ChatCompletionCreateParamsNonStreaming = {
      model,
      messages: [
        { role: "system", content: options.system },
        { role: "user", content: options.user },
      ],
      response_format: zodResponseFormat(options.schema, options.name),
      max_completion_tokens: options.maxTokens,
      store: false,
    };
    if (!rejected.has(`${model}:temperature`)) params.temperature = TEMPERATURE;
    const effort = env.openaiReasoningEffort;
    if (effort && !rejected.has(`${model}:reasoning_effort`)) {
      params.reasoning_effort = effort as ChatCompletionCreateParamsNonStreaming["reasoning_effort"];
    }
    return client.chat.completions.create(params);
  };

  try {
    let completion;
    // Some models accept only the default temperature, or have no reasoning setting.
    for (let attempt = 0; ; attempt++) {
      try {
        completion = await create();
        break;
      } catch (error) {
        const param = error instanceof BadRequestError ? error.param : null;
        const key = `${model}:${param}`;
        if (attempt < 2 && (param === "temperature" || param === "reasoning_effort") && !rejected.has(key)) {
          rejected.add(key);
          continue;
        }
        throw error;
      }
    }

    const choice = completion.choices[0];
    if (!choice?.message.content || choice.message.refusal || choice.finish_reason !== "stop") {
      throw new AppError("SERVICE_BUSY", `unusable completion (${choice?.finish_reason ?? "none"})`);
    }
    const parsed = options.schema.safeParse(JSON.parse(choice.message.content));
    if (!parsed.success) throw new AppError("SERVICE_BUSY", "completion did not match the schema");
    return parsed.data;
  } catch (error) {
    if (error instanceof SyntaxError) throw new AppError("SERVICE_BUSY", "completion was not JSON");
    throw toAppError(error);
  }
}
