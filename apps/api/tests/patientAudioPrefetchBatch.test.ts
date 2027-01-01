import { buildTtsCacheKey } from "../src/utils/ttsCache";
import {
  handlePatientAudioQueueMessage,
  type PatientAudioQueueMessage,
} from "../src/services/patientAudioQueueService";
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

const setupPublished = async (env: RuntimeEnv) => {
  const { db } = setupDb();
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
      patient_text: "Je me sens seul.",
      language: "fr-CH",
      meta: null,
      created_at: Date.now(),
      updated_at: Date.now(),
    },
  ]);

  return { app, userId, db, storage };
};

test("prefetch batch returns ready items for patient audio", async () => {
  const env = createEnv();
  const { app, userId, db } = await setupPublished(env);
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

test("single, batch, and ready-only lookups select the published voice, regardless of the client's locale", async () => {
  const env = createEnv({
    openaiTtsModel: "gpt-live-1.2",
    openaiTtsVoice: "gleam",
    openaiTtsFormat: "wav",
  });
  const { app, db, userId, storage } = await setupPublished(env);
  const headers = {
    ...(await createAuthHeader(db, env, userId)),
    "Content-Type": "application/json",
    "Accept-Language": "en-US",
  };
  const request = (server: typeof app, batch: boolean) =>
    server.request(
      "/api/v1/practice/patient-audio/prefetch" + (batch ? "-batch" : ""),
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          practice_mode: "real_time",
          exercise_id: "task-1",
          language: "en",
          ...(batch
            ? { statement_ids: ["statement-1", "statement-2"] }
            : { statement_id: "statement-2" }),
        }),
      },
    );
  const response = await request(app, true);
  assert.equal(response.status, 200);
  const batch = await response.json();
  const key = async (text: string, voice: string) =>
    (
      await buildTtsCacheKey({
        text,
        model: "gpt-live-1.2",
        format: "wav",
        voice,
      })
    ).cacheKey;
  const french = await key("Je me sens seul.", "sillage");
  assert.deepEqual(
    batch.items.map((row: { cache_key: string }) => row.cache_key),
    [await key("Patient line one.", "gleam"), french],
  );
  assert.equal((await (await request(app, false)).json()).cache_key, french);

  const cacheOnly = createApiApp({
    db,
    env: {
      ...env,
      studioCredits: {
        mode: "test",
        openAiKey: "",
        stripeWebhookSecret: "",
        stripeKey: "",
        returnOrigin: "http://localhost",
        packs: [],
      },
    },
    tts: {
      storage: {
        ...storage,
        headObject: async () =>
          assert.fail("Ready-only lookup attempted generation"),
      },
    },
  });
  assert.equal(
    (await (await request(cacheOnly, false)).json()).cache_key,
    french,
  );
  assert.deepEqual(
    (await (await request(cacheOnly, true)).json()).items,
    batch.items,
  );
});

test("queue messages carry the stored language and the exact matching server-side cache key", async () => {
  const env = createEnv({
    openaiTtsModel: "gpt-live-1.2",
    openaiTtsVoice: "gleam",
    openaiTtsFormat: "wav",
  });
  const { db, userId, storage } = await setupPublished(env);
  const queued: PatientAudioQueueMessage[] = [];
  const app = createApiApp({
    db,
    env,
    tts: {
      storage: { ...storage, headObject: async () => ({ exists: false }) },
    },
    queues: {
      patientAudio: {
        send: async (message) => {
          queued.push(message);
        },
      },
    },
  });
  const response = await app.request(
    "/api/v1/practice/patient-audio/prefetch",
    {
      method: "POST",
      headers: {
        ...(await createAuthHeader(db, env, userId)),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        practice_mode: "real_time",
        exercise_id: "task-1",
        statement_id: "statement-2",
        language: "en",
        text: "client text",
      }),
    },
  );
  const payload = await response.json();
  assert.equal(queued.length, 1);
  assert.equal(queued[0].language, "fr-CH");
  assert.equal(queued[0].text, "Je me sens seul.");
  const expected = await buildTtsCacheKey({
    text: queued[0].text,
    model: "gpt-live-1.2",
    format: "wav",
    voice: "sillage",
  });
  assert.equal(payload.cache_key, expected.cacheKey);
  const hits: string[] = [];
  const target = {
    ...storage,
    headObject: async (_bucket: string, key: string) => {
      hits.push(key);
      return { exists: true, etag: "etag", size: 3 };
    },
  };
  await handlePatientAudioQueueMessage(db, env, target, queued[0]);
  await handlePatientAudioQueueMessage(db, env, target, {
    ...queued[0],
    language: undefined,
  });
  assert.deepEqual(
    hits,
    Array(2).fill("tts/gpt-live-1.2/sillage/" + expected.cacheKey + ".wav"),
  );
});
