import { createAuthTestEnv, createManagedSessionHeaders } from "./authFixture";
import assert from "node:assert/strict";
import { applyMigrations } from "./applyMigrations";
import { test } from "node:test";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { createApiApp } from "../src/app";
import type { RuntimeEnv } from "../src/env";
import { taskExamples, tasks, userSettings, users } from "../src/db/schema";

const createEnv = (overrides: Partial<RuntimeEnv> = {}): RuntimeEnv => ({
  ...createAuthTestEnv(),
  aiMode: "openai_only",
  openaiApiKey: "server-openai-key",
  openaiKeyEncryptionSecret: "",
  adminEmails: [],
  adminGroups: [],
  cfAccessAud: "",
  cfAccessIssuer: "",
  bypassAdminAuth: false,
  devAdminToken: "",
  environment: "test",
  localSttUrl: "http://localhost:7001",
  localLlmUrl: "http://localhost:7002",
  localLlmModel: "test-llm",
  localTtsUrl: "http://localhost:7003",
  localTtsModel: "test-tts",
  localTtsVoice: "marin",
  localTtsFormat: "mp3",
  openaiTtsModel: "gpt-4o-mini-tts",
  openaiTtsVoice: "marin",
  openaiTtsFormat: "mp3",
  openaiTtsInstructions: "Speak like a patient.",
  r2Bucket: "tts-bucket",
  r2PublicBaseUrl: "",
  ...overrides,
});

const setupDb = () => {
  const sqlite = new Database(":memory:");
  applyMigrations(sqlite);
  const db = drizzle(sqlite);
  return { db, sqlite };
};

const createAuthHeader = async (
  db: Parameters<typeof createManagedSessionHeaders>[0],
  env: RuntimeEnv,
  userId: string,
) =>
  createManagedSessionHeaders(db, env, userId, { email: "user@example.com" });

test("prefetch batch returns ready items for patient audio", async () => {
  const { db } = setupDb();
  const env = createEnv();
  const storage = {
    headObject: async () => ({ exists: true, etag: "etag", size: 3 }),
    putObject: async () => ({ etag: "etag" }),
    getObject: async () => ({
      body: new Uint8Array([1, 2, 3]),
      contentType: "audio/mpeg",
      etag: "etag",
      contentLength: 3,
    }),
  };
  const app = createApiApp({ env, db, tts: { storage } });
  const userId = "user-1";

  await db.insert(users).values({
    id: userId,
    email: "user@example.com",
    display_name: "Player One",
    bio: null,
    is_profile_public: 1,
    created_at: Date.now(),
  });
  await db.insert(userSettings).values({
    user_id: userId,
    ai_mode: "openai_only",
    local_stt_url: null,
    local_llm_url: null,
    store_audio: 0,
    openai_key_ciphertext: null,
    openai_key_iv: null,
    openai_key_kid: null,
    updated_at: Date.now(),
    created_at: Date.now(),
  });
  await db.insert(tasks).values({
    id: "task-1",
    slug: "task-1",
    title: "Published task",
    description: "A published patient audio task.",
    skill_domain: "test",
    base_difficulty: 1,
    general_objective: null,
    tags: [],
    language: "en",
    is_published: true,
    parent_task_id: null,
    created_at: Date.now(),
    updated_at: Date.now(),
  });
  await db.insert(taskExamples).values([
    {
      id: "statement-1",
      task_id: "task-1",
      difficulty: 1,
      severity_label: null,
      patient_text: "Patient line one.",
      language: "en",
      meta: null,
      created_at: Date.now(),
      updated_at: Date.now(),
    },
    {
      id: "statement-2",
      task_id: "task-1",
      difficulty: 2,
      severity_label: null,
      patient_text: "Patient line two.",
      language: "en",
      meta: null,
      created_at: Date.now(),
      updated_at: Date.now(),
    },
  ]);

  const response = await app.request(
    "/api/v1/practice/patient-audio/prefetch-batch",
    {
      method: "POST",
      headers: {
        ...(await createAuthHeader(db, env, userId)),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        exercise_id: "task-1",
        practice_mode: "real_time",
        statement_ids: ["statement-1", "statement-2"],
      }),
    },
  );

  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.ready_count, 2);
  assert.equal(payload.total_count, 2);
  assert.equal(payload.items.length, 2);
  assert.equal(payload.items[0].status, "ready");
  assert.ok(payload.items[0].cache_key);
  assert.ok(payload.items[0].audio_url);
});

test("prefetch batch reports unavailable when no OpenAI key is configured", async () => {
  const { db } = setupDb();
  const env = createEnv({ openaiApiKey: "" });
  const storage = {
    headObject: async () => ({ exists: false }),
    putObject: async () => ({ etag: "etag" }),
    getObject: async () => ({
      body: new Uint8Array([1, 2, 3]),
      contentType: "audio/mpeg",
      etag: "etag",
      contentLength: 3,
    }),
  };
  const app = createApiApp({ env, db, tts: { storage } });
  const userId = "user-1";

  await db.insert(users).values({
    id: userId,
    email: "user@example.com",
    display_name: "Player One",
    bio: null,
    is_profile_public: 1,
    created_at: Date.now(),
  });
  await db.insert(userSettings).values({
    user_id: userId,
    ai_mode: "openai_only",
    local_stt_url: null,
    local_llm_url: null,
    store_audio: 0,
    openai_key_ciphertext: null,
    openai_key_iv: null,
    openai_key_kid: null,
    updated_at: Date.now(),
    created_at: Date.now(),
  });
  await db.insert(tasks).values({
    id: "task-1",
    slug: "task-1",
    title: "Published task",
    description: "A published patient audio task.",
    skill_domain: "test",
    base_difficulty: 1,
    general_objective: null,
    tags: [],
    language: "en",
    is_published: true,
    parent_task_id: null,
    created_at: Date.now(),
    updated_at: Date.now(),
  });
  await db.insert(taskExamples).values({
    id: "statement-1",
    task_id: "task-1",
    difficulty: 1,
    severity_label: null,
    patient_text: "Patient line one.",
    language: "en",
    meta: null,
    created_at: Date.now(),
    updated_at: Date.now(),
  });

  const response = await app.request(
    "/api/v1/practice/patient-audio/prefetch-batch",
    {
      method: "POST",
      headers: {
        ...(await createAuthHeader(db, env, userId)),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        exercise_id: "task-1",
        practice_mode: "real_time",
        statement_ids: ["statement-1"],
      }),
    },
  );

  assert.equal(response.status, 502);
});
