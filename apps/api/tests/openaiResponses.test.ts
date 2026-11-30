import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs/promises";
import { z } from "zod";
import {
  createStructuredResponse,
  createTextResponse,
} from "../src/providers/openaiResponses";
import { getOpenAiAccessIssue } from "../src/providers/providerErrors";

const mockOpenAI = (payload: unknown) => ({
  responses: {
    create: async () => payload,
  },
});

test("createTextResponse extracts output_text", async () => {
  const result = await createTextResponse({
    apiKey: "test-key",
    model: "gpt-5.1",
    input: "hi",
    client: mockOpenAI({
      output: [{ content: [{ type: "output_text", text: "hello world" }] }],
      _request_id: "req_123",
    }),
  });

  assert.equal(result.text, "hello world");
  assert.equal(result.responseId, "req_123");
});

test("createStructuredResponse validates with Zod", async () => {
  const schema = z.object({ ok: z.boolean() });
  const result = await createStructuredResponse({
    apiKey: "test-key",
    model: "gpt-5.1",
    input: "payload",
    schemaName: "TestSchema",
    schema,
    client: mockOpenAI({
      output: [{ content: [{ type: "output_text", text: '{"ok":true}' }] }],
      _request_id: "req_456",
    }),
  });

  assert.deepEqual(result.value, { ok: true });
  assert.equal(result.responseId, "req_456");
});

test("structured evaluation preserves an OpenAI authorization failure", async () => {
  const client = {
    responses: {
      create: async () => {
        throw Object.assign(new Error("private-provider-error"), {
          status: 401,
        });
      },
    },
  };
  await assert.rejects(
    createStructuredResponse({
      apiKey: "test-key",
      model: "gpt-6.2-sol",
      input: "payload",
      schemaName: "TestSchema",
      schema: z.object({ ok: z.boolean() }),
      client,
    }),
    (error: unknown) => {
      assert.equal(getOpenAiAccessIssue(error), "OPENAI_KEY_REJECTED");
      assert.doesNotMatch(String(error), /private-provider-error/);
      return true;
    },
  );
});

test("no direct OpenAI fetch usage outside providers (except key validation)", async () => {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const srcRoot = path.resolve(__dirname, "../src");
  const allowedFile = path.join(srcRoot, "app.ts");

  const files: string[] = [];
  const walk = async (dir: string) => {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile() && entry.name.endsWith(".ts")) {
        files.push(full);
      }
    }
  };

  await walk(srcRoot);
  const offenders: string[] = [];
  for (const file of files) {
    const contents = await fs.readFile(file, "utf8");
    if (!contents.includes("api.openai.com/v1")) continue;
    if (file === allowedFile) continue;
    offenders.push(path.relative(srcRoot, file));
  }

  assert.deepEqual(offenders, []);
});

test("metered feedback counts the full structured prompt and verifies Standard usage", async () => {
  const calls: Array<{
    kind: string;
    body: Record<string, unknown>;
    options: Record<string, unknown>;
  }> = [];
  const usage: unknown[] = [];
  let count = 20_000;
  let tier = "default";
  let reads = 0;
  let writes = 0;
  const client = {
    responses: {
      inputTokens: {
        count: async (
          body: Record<string, unknown>,
          options: Record<string, unknown>,
        ) => {
          calls.push({ kind: "count", body, options });
          return { input_tokens: count };
        },
      },
      create: async (
        body: Record<string, unknown>,
        options: Record<string, unknown>,
      ) => {
        calls.push({ kind: "create", body, options });
        return {
          output_text: '{"ok":true}',
          status: "completed",
          model: "gpt-6.2-sol",
          service_tier: tier,
          usage: {
            input_tokens: 20_000,
            input_tokens_details: {
              cached_tokens: reads,
              cache_write_tokens: writes,
            },
            output_tokens: 16_384,
          },
        };
      },
    },
  };
  const request = {
    apiKey: "test-key",
    model: "gpt-6.2-sol",
    input: "response",
    instructions: "Grade with the supplied rubric.",
    schemaName: "TestSchema",
    schema: z.object({ ok: z.boolean() }),
    reasoningEffort: "xhigh" as const,
    onCreditUsage: (measured: unknown) => usage.push(measured),
    client,
  };
  await createStructuredResponse(request);
  assert.deepEqual(usage, [
    { inputTokens: 20_000, cachedInputTokens: 0, outputTokens: 16_384 },
  ]);
  assert.deepEqual(
    calls.map((call) => call.kind),
    ["count", "create"],
  );
  assert.deepEqual(calls[0].body.text, calls[1].body.text);
  assert.equal(calls[0].body.instructions, calls[1].body.instructions);
  assert.equal(calls[1].body.max_output_tokens, 16_384);
  assert.equal(calls[1].body.service_tier, "default");
  assert.deepEqual(calls[1].body.prompt_cache_options, { mode: "explicit" });
  assert.equal(calls[1].body.input, "response");
  assert.equal(calls[1].body.store, false);
  assert.ok(calls.every((call) => call.options.maxRetries === 0));

  count = 20_001;
  await assert.rejects(createStructuredResponse(request));
  assert.deepEqual(
    calls.map((call) => call.kind),
    ["count", "create", "count"],
  );
  count = 20_000;
  tier = "priority";
  await assert.rejects(createStructuredResponse(request));
  tier = "default";
  writes = 3_000;
  await assert.rejects(createStructuredResponse(request));
  writes = 0;
  reads = 1_200;
  await assert.rejects(createStructuredResponse(request));
  assert.equal(usage.length, 1);
});
