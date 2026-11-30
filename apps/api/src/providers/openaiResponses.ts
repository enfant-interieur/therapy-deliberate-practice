import OpenAI from "openai";
import {
  CREDIT_MAX_INPUT_TOKENS,
  CREDIT_MAX_OUTPUT_TOKENS,
  type CreditUsage,
} from "@deliberate/shared";
import { z } from "zod";
import { attemptJsonRepair } from "../utils/jsonRepair";
import { getOpenAIClient } from "./openaiClient";
import {
  createProviderError,
  getErrorRequestId,
  getOpenAiAccessIssue,
} from "./providerErrors";

type OpenAIResponseInput = {
  apiKey: string;
  model: string;
  instructions?: string;
  input: string;
  temperature?: number;
  reasoningEffort?: "none" | "low" | "medium" | "high" | "xhigh" | "max";
  maxOutputTokens?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  client?: OpenAI;
};

type StructuredResponseInput<T> = OpenAIResponseInput & {
  schemaName: string;
  schema: z.ZodSchema<T>;
  onCreditUsage?: (usage: CreditUsage) => void;
};

type OpenAIResponseResult<T> = {
  value: T;
  responseId?: string;
  responseObjectId?: string;
};

type OpenAITextResult = {
  text: string;
  responseId?: string;
  responseObjectId?: string;
};

/*
  Responses API mapping:
  - System prompt goes into the `instructions` field.
  - User input goes into the `input` field (plain text).
  - Structured Outputs attach `text.format: { type: "json_schema", json_schema: { name, schema, strict: true } }`.
  - Output text/JSON is extracted from `response.output[].content[].text` (type `output_text`) or
    the top-level `output_text` convenience field when present.
  - Structured outputs are parsed/repair-attempted once and then validated with Zod as the final gate.
*/

const getResponseRequestId = (response: unknown) => {
  if (!response || typeof response !== "object") return undefined;
  const record = response as { _request_id?: string; request_id?: string };
  return record._request_id ?? record.request_id;
};

const getResponseObjectId = (response: unknown) => {
  if (!response || typeof response !== "object") return undefined;
  const record = response as { id?: string };
  return record.id;
};

const extractOutputText = (payload: unknown): string | null => {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as {
    status?: string;
    output_text?: string;
    output?: Array<{ content?: Array<{ type?: string; text?: string }> }>;
  };
  if (record.status && record.status !== "completed") {
    throw createProviderError(
      "OpenAI response did not complete. Retry with your saved input.",
      { requestId: getResponseRequestId(payload) },
    );
  }
  const items =
    (payload as { output?: Array<{ content?: Array<{ type?: string }> }> })
      .output ?? [];
  if (
    items.some((item) => item.content?.some((part) => part.type === "refusal"))
  ) {
    throw createProviderError(
      "OpenAI declined this request. Review the input before retrying.",
      { requestId: getResponseRequestId(payload) },
    );
  }
  if (typeof record.output_text === "string" && record.output_text.trim()) {
    return record.output_text;
  }
  const output = record.output ?? [];
  for (const item of output) {
    for (const content of item.content ?? []) {
      if (content?.type === "output_text" && typeof content.text === "string") {
        return content.text;
      }
    }
  }
  return null;
};

const buildStrictJsonSchema = (
  schema: z.ZodSchema<unknown>,
  _schemaName: string,
) => {
  const root = z.toJSONSchema(schema, {
    target: "draft-07",
    reused: "inline",
  }) as Record<string, unknown>;

  if (
    root &&
    typeof root === "object" &&
    root.type == null &&
    root.properties
  ) {
    root.type = "object";
  }

  // OpenAI strict schema rules:
  // - additionalProperties must be false for every object
  // - required must exist and include every key in properties
  const ensureRequiredAllProps = (record: Record<string, unknown>) => {
    if (!record.properties || typeof record.properties !== "object") return;
    const props = record.properties as Record<string, unknown>;
    const keys = Object.keys(props);

    // Always require all keys (OpenAI strict expects this)
    record.required = keys;
  };

  const enforceStrict = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    const record = node as Record<string, unknown>;
    const type = record.type;
    if (type === "object" && record.properties) {
      if (!("additionalProperties" in record)) {
        record.additionalProperties = false;
      }
      ensureRequiredAllProps(record);
      for (const value of Object.values(
        record.properties as Record<string, unknown>,
      )) {
        enforceStrict(value);
      }
    }
    if (type === "array" && record.items) {
      enforceStrict(record.items);
    }
    if (record.anyOf && Array.isArray(record.anyOf)) {
      for (const value of record.anyOf) {
        enforceStrict(value);
      }
    }
    if (record.oneOf && Array.isArray(record.oneOf)) {
      for (const value of record.oneOf) {
        enforceStrict(value);
      }
    }
    if (record.allOf && Array.isArray(record.allOf)) {
      for (const value of record.allOf) {
        enforceStrict(value);
      }
    }
  };
  enforceStrict(root);
  return root;
};
const toSdkError = (error: unknown, fallback: string) => {
  const requestId = getErrorRequestId(error);
  const status =
    error && typeof error === "object" && "status" in error
      ? (error as { status?: number }).status
      : undefined;
  const prefix = status ? `${fallback} (${status})` : fallback;
  return createProviderError(
    `${prefix}${requestId ? ` [${requestId}]` : ""}. Your input is preserved; retry or check provider settings.`,
    {
      requestId,
      logFields: status ? { status } : undefined,
      openAiAccessIssue: getOpenAiAccessIssue(error),
    },
  );
};

export const createTextResponse = async ({
  apiKey,
  model,
  instructions,
  input,
  temperature,
  reasoningEffort,
  maxOutputTokens = 16_384,
  timeoutMs = 180_000,
  signal,
  client,
}: OpenAIResponseInput): Promise<OpenAITextResult> => {
  const openai = client ?? getOpenAIClient({ apiKey });
  let response: unknown;
  try {
    response = await openai.responses.create(
      {
        model,
        input,
        instructions,
        ...(reasoningEffort ? { reasoning: { effort: reasoningEffort } } : {}),
        ...(!reasoningEffort || reasoningEffort === "none"
          ? { temperature }
          : {}),
        max_output_tokens: maxOutputTokens,
        store: false,
      },
      { timeout: timeoutMs, maxRetries: 0, signal },
    );
  } catch (error) {
    throw toSdkError(error, "OpenAI Responses failed");
  }

  const responseId = getResponseRequestId(response);
  const responseObjectId = getResponseObjectId(response);
  const text = extractOutputText(response);
  if (!text) {
    throw createProviderError(
      `OpenAI Responses returned empty output${responseId ? ` [${responseId}]` : ""}`,
      { requestId: responseId },
    );
  }
  return { text, responseId, responseObjectId };
};

export const createStructuredResponse = async <T>({
  apiKey,
  model,
  instructions,
  input,
  temperature,
  reasoningEffort,
  maxOutputTokens = 16_384,
  timeoutMs = 180_000,
  signal,
  schemaName,
  schema,
  client,
  onCreditUsage,
}: StructuredResponseInput<T>): Promise<OpenAIResponseResult<T>> => {
  const jsonSchema = buildStrictJsonSchema(schema, schemaName);
  const openai = client ?? getOpenAIClient({ apiKey });
  const request = {
    model,
    input,
    instructions,
    ...(reasoningEffort ? { reasoning: { effort: reasoningEffort } } : {}),
    ...(!reasoningEffort || reasoningEffort === "none" ? { temperature } : {}),
    text: {
      format: {
        type: "json_schema" as const,
        name: schemaName,
        schema: jsonSchema,
        strict: true,
      },
    },
  };
  let response: OpenAI.Responses.Response;
  try {
    if (onCreditUsage) {
      const { input_tokens: count } = await openai.responses.inputTokens.count(
        request,
        { timeout: 20_000, maxRetries: 0, signal },
      );
      if (
        !Number.isSafeInteger(count) ||
        count <= 0 ||
        count > CREDIT_MAX_INPUT_TOKENS
      ) {
        throw new Error(
          "The feedback prompt is above the Studio Credits input limit.",
        );
      }
    }
    response = await openai.responses.create(
      {
        ...request,
        max_output_tokens: onCreditUsage
          ? CREDIT_MAX_OUTPUT_TOKENS
          : maxOutputTokens,
        store: false,
        ...(onCreditUsage
          ? {
              service_tier: "default" as const,
              prompt_cache_options: { mode: "explicit" as const },
            }
          : {}),
      },
      { timeout: timeoutMs, maxRetries: 0, signal },
    );
    if (onCreditUsage) {
      const usage = response.usage;
      const inputTokens = usage?.input_tokens ?? -1;
      const cachedInputTokens = usage?.input_tokens_details?.cached_tokens;
      const cacheWriteTokens = usage?.input_tokens_details?.cache_write_tokens;
      const outputTokens = usage?.output_tokens ?? -1;
      const modelMatches =
        response.model === model ||
        (/^gpt-6\.2-sol-\d{4}-\d{2}-\d{2}$/.test(response.model) &&
          model === "gpt-6.2-sol");
      if (
        response.status !== "completed" ||
        response.service_tier !== "default" ||
        !modelMatches ||
        ![inputTokens, outputTokens].every(Number.isSafeInteger) ||
        inputTokens <= 0 ||
        inputTokens > CREDIT_MAX_INPUT_TOKENS ||
        cachedInputTokens !== 0 ||
        cacheWriteTokens !== 0 ||
        outputTokens <= 0 ||
        outputTokens > CREDIT_MAX_OUTPUT_TOKENS
      ) {
        throw new Error(
          "The Studio could not verify the cost of this feedback.",
        );
      }
      onCreditUsage({ inputTokens, cachedInputTokens, outputTokens });
    }
  } catch (error) {
    throw toSdkError(error, "OpenAI Responses failed");
  }

  const responseId = getResponseRequestId(response);
  const responseObjectId = getResponseObjectId(response);
  const rawText = extractOutputText(response);
  if (!rawText) {
    throw createProviderError(
      `OpenAI Responses returned empty output${responseId ? ` [${responseId}]` : ""}`,
      { requestId: responseId },
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (error) {
    const repaired = attemptJsonRepair(rawText);
    if (repaired) {
      parsed = JSON.parse(repaired);
    } else {
      throw createProviderError(
        `OpenAI Responses returned invalid JSON${
          responseId ? ` [${responseId}]` : ""
        }. Review the input before retrying.`,
        { requestId: responseId },
      );
    }
  }

  const validated = schema.safeParse(parsed);
  if (!validated.success) {
    throw createProviderError(
      `OpenAI Responses schema validation failed${
        responseId ? ` [${responseId}]` : ""
      }. Review the input before retrying.`,
      {
        requestId: responseId,
        logFields: {
          validation_issues: validated.error.issues.map((issue) => ({
            code: issue.code,
            path: issue.path,
          })),
        },
      },
    );
  }

  return { value: validated.data, responseId, responseObjectId };
};
