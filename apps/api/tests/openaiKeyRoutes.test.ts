import {
  TEST_AUTH_SECRET,
  createAuthTestEnv,
  createManagedSessionHeaders,
} from "./authFixture";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { after, test } from "node:test";
import path from "node:path";
import { eq } from "drizzle-orm";
import { createApiApp } from "../src/app";
import { ensureSchema } from "../src/db/init";
import { userSettings } from "../src/db/schema";
import { createSqliteDb } from "../src/db/sqlite";
import { resolveEnv } from "../src/env";
import { decryptOpenAiKey } from "../src/utils/crypto";

const encryptionSecret = "openai-key-encryption-test-secret";
const fakeOpenAiKey = (label: string) => `sk-${label}-${"test-only".repeat(4)}`;
const ownerKey = fakeOpenAiKey("owner");
const otherKey = fakeOpenAiKey("other");
const testStorage = {
  headObject: async () => ({ exists: false }),
  putObject: async () => ({}),
  getObject: async () => ({
    body: new Uint8Array(),
    contentType: "audio/mpeg",
  }),
};

const activeTempDirectories = new Set<string>();

after(async () => {
  await Promise.all(
    [...activeTempDirectories].map((directory) =>
      rm(directory, { recursive: true, force: true }),
    ),
  );
  activeTempDirectories.clear();
});

const createHarness = async (secret = encryptionSecret) => {
  const tempDirectory = await mkdtemp(
    path.join(tmpdir(), "therapy-openai-key-routes-"),
  );
  activeTempDirectories.add(tempDirectory);
  const dbPath = path.join(tempDirectory, "test.sqlite");
  ensureSchema(dbPath);
  const db = createSqliteDb(dbPath);
  const env = resolveEnv({
    ENV: "test",
    AUTH_SECRET: TEST_AUTH_SECRET,
    AUTH_BASE_URL: "http://localhost",
    OPENAI_KEY_ENCRYPTION_SECRET: secret,
  });
  const app = createApiApp({ env, db, tts: { storage: testStorage } });

  return {
    app,
    db,
    env,
    cleanup: async () => {
      try {
        await rm(tempDirectory, { recursive: true, force: true });
      } finally {
        activeTempDirectories.delete(tempDirectory);
      }
    },
  };
};

const authHeaders = async (
  db: Parameters<typeof createManagedSessionHeaders>[0],
  userId: string,
) => ({
  ...(await createManagedSessionHeaders(db, createAuthTestEnv(), userId)),
  "Content-Type": "application/json",
});

const saveKey = async (
  app: ReturnType<typeof createApiApp>,
  db: Parameters<typeof createManagedSessionHeaders>[0],
  userId: string,
  openaiApiKey: string,
) =>
  app.request("/api/v1/me/openai-key", {
    method: "PUT",
    headers: await authHeaders(db, userId),
    body: JSON.stringify({ openaiApiKey }),
  });

test("OpenAI keys are encrypted, owner-scoped, omitted from reads, and removable", async () => {
  const { app, db, cleanup } = await createHarness();
  try {
    const ownerSave = await saveKey(app, db, "key-owner", ownerKey);
    assert.equal(ownerSave.status, 200);
    const ownerSavePayload = await ownerSave.json();
    assert.deepEqual(ownerSavePayload, { ok: true, hasOpenAiKey: true });
    assert.equal(JSON.stringify(ownerSavePayload).includes(ownerKey), false);

    const otherSave = await saveKey(app, db, "key-other", otherKey);
    assert.equal(otherSave.status, 200);

    const [ownerSettings] = await db
      .select()
      .from(userSettings)
      .where(eq(userSettings.user_id, "key-owner"));
    const [otherSettings] = await db
      .select()
      .from(userSettings)
      .where(eq(userSettings.user_id, "key-other"));

    assert.ok(ownerSettings?.openai_key_ciphertext);
    assert.ok(ownerSettings.openai_key_iv);
    assert.equal(ownerSettings.openai_key_kid, "v1");
    assert.equal(ownerSettings.openai_key_ciphertext.includes(ownerKey), false);
    assert.equal(
      await decryptOpenAiKey(encryptionSecret, {
        ciphertextB64: ownerSettings.openai_key_ciphertext,
        ivB64: ownerSettings.openai_key_iv,
      }),
      ownerKey,
    );
    assert.ok(otherSettings?.openai_key_ciphertext);

    for (const endpoint of ["/api/v1/me", "/api/v1/me/settings"]) {
      const response = await app.request(endpoint, {
        headers: await authHeaders(db, "key-owner"),
      });
      assert.equal(response.status, 200);
      const serialized = JSON.stringify(await response.json());
      assert.equal(serialized.includes(ownerKey), false);
      assert.equal(serialized.includes("openai_key_ciphertext"), false);
      assert.equal(serialized.includes("openai_key_iv"), false);
    }

    const removeResponse = await app.request("/api/v1/me/openai-key", {
      method: "DELETE",
      headers: await authHeaders(db, "key-owner"),
    });
    assert.equal(removeResponse.status, 200);
    assert.deepEqual(await removeResponse.json(), {
      ok: true,
      hasOpenAiKey: false,
    });

    const [removedOwnerSettings] = await db
      .select()
      .from(userSettings)
      .where(eq(userSettings.user_id, "key-owner"));
    const [preservedOtherSettings] = await db
      .select()
      .from(userSettings)
      .where(eq(userSettings.user_id, "key-other"));
    assert.equal(removedOwnerSettings?.openai_key_ciphertext, null);
    assert.equal(removedOwnerSettings?.openai_key_iv, null);
    assert.equal(removedOwnerSettings?.openai_key_kid, null);
    assert.equal(
      preservedOtherSettings?.openai_key_ciphertext,
      otherSettings.openai_key_ciphertext,
    );
  } finally {
    await cleanup();
  }
});

test("invalid or unencryptable key updates fail closed without replacing the stored key", async () => {
  const { app, db, env, cleanup } = await createHarness();
  try {
    assert.equal(
      (await saveKey(app, db, "rollback-owner", ownerKey)).status,
      200,
    );
    const readStored = async () =>
      (
        await db
          .select()
          .from(userSettings)
          .where(eq(userSettings.user_id, "rollback-owner"))
      )[0];
    const before = await readStored();

    const invalidKey = await saveKey(app, db, "rollback-owner", "not-a-key");
    assert.equal(invalidKey.status, 400);
    assert.deepEqual(await invalidKey.json(), { error: "Invalid OpenAI key" });
    assert.deepEqual(await readStored(), before);

    const invalidJson = await app.request("/api/v1/me/openai-key", {
      method: "PUT",
      headers: await authHeaders(db, "rollback-owner"),
      body: "{",
    });
    assert.equal(invalidJson.status, 400);
    assert.deepEqual(await invalidJson.json(), { error: "Invalid JSON body" });
    assert.deepEqual(await readStored(), before);

    const oversized = await saveKey(
      app,
      db,
      "rollback-owner",
      `sk-${"x".repeat(20_000)}`,
    );
    assert.equal(oversized.status, 413);
    assert.deepEqual(await oversized.json(), {
      error: "OpenAI key payload is too large",
    });
    assert.deepEqual(await readStored(), before);

    const misconfiguredApp = createApiApp({
      env: { ...env, openaiKeyEncryptionSecret: "" },
      db,
      tts: { storage: testStorage },
    });
    const missingSecret = await saveKey(
      misconfiguredApp,
      db,
      "rollback-owner",
      otherKey,
    );
    assert.equal(missingSecret.status, 500);
    assert.equal(
      JSON.stringify(await missingSecret.json()).includes(otherKey),
      false,
    );
    assert.deepEqual(await readStored(), before);
  } finally {
    await cleanup();
  }
});

test("OpenAI validation is destination-bound, failure-safe, and rate limited before transmission", async () => {
  const { app, db, cleanup } = await createHarness();
  const originalFetch = globalThis.fetch;
  try {
    assert.equal(
      (await saveKey(app, db, "validation-owner", ownerKey)).status,
      200,
    );
    const [storedBefore] = await db
      .select()
      .from(userSettings)
      .where(eq(userSettings.user_id, "validation-owner"));

    const outbound: Array<{
      url: string;
      method: string | undefined;
      authorization: string | null;
      body: BodyInit | null | undefined;
    }> = [];
    globalThis.fetch = async (input, init) => {
      const headers = new Headers(init?.headers);
      outbound.push({
        url: String(input),
        method: init?.method,
        authorization: headers.get("authorization"),
        body: init?.body,
      });
      const authorization = headers.get("authorization");
      return new Response(null, {
        status: authorization === `Bearer ${ownerKey}` ? 200 : 401,
      });
    };

    const storedValidation = await app.request(
      "/api/v1/me/openai-key/validate",
      {
        method: "POST",
        headers: await authHeaders(db, "validation-owner"),
        body: JSON.stringify({}),
      },
    );
    assert.equal(storedValidation.status, 200);
    const validationPayload = await storedValidation.json();
    assert.deepEqual(validationPayload, { ok: true });
    assert.equal(JSON.stringify(validationPayload).includes(ownerKey), false);
    assert.deepEqual(outbound, [
      {
        url: "https://api.openai.com/v1/models",
        method: "GET",
        authorization: `Bearer ${ownerKey}`,
        body: undefined,
      },
    ]);

    const malformedValidation = await app.request(
      "/api/v1/me/openai-key/validate",
      {
        method: "POST",
        headers: await authHeaders(db, "validation-owner"),
        body: "{",
      },
    );
    assert.equal(malformedValidation.status, 400);
    assert.deepEqual(await malformedValidation.json(), {
      ok: false,
      error: "Invalid JSON body",
    });
    assert.equal(outbound.length, 1);

    const invalidShapeValidation = await app.request(
      "/api/v1/me/openai-key/validate",
      {
        method: "POST",
        headers: await authHeaders(db, "validation-owner"),
        body: JSON.stringify({ openaiApiKey: 42 }),
      },
    );
    assert.equal(invalidShapeValidation.status, 400);
    assert.deepEqual(await invalidShapeValidation.json(), {
      ok: false,
      error: "Invalid OpenAI key payload",
    });
    assert.equal(outbound.length, 1);

    const rejectedKey = fakeOpenAiKey("rejected");
    const rejectedValidation = await app.request(
      "/api/v1/me/openai-key/validate",
      {
        method: "POST",
        headers: await authHeaders(db, "validation-owner"),
        body: JSON.stringify({ openaiApiKey: rejectedKey }),
      },
    );
    assert.equal(rejectedValidation.status, 400);
    const rejectedPayload = await rejectedValidation.json();
    assert.deepEqual(rejectedPayload, {
      ok: false,
      error: "OpenAI rejected this key (401).",
    });
    assert.equal(JSON.stringify(rejectedPayload).includes(rejectedKey), false);
    const [storedAfter] = await db
      .select()
      .from(userSettings)
      .where(eq(userSettings.user_id, "validation-owner"));
    assert.deepEqual(storedAfter, storedBefore);

    const rateLimitUser = "key-rate-limit-user";
    const rateLimitHeaders = await authHeaders(db, rateLimitUser);
    const rateLimitKey = fakeOpenAiKey("rate-limit");
    const outboundBeforeRateLimit = outbound.length;
    for (let index = 0; index < 10; index += 1) {
      const response = await app.request("/api/v1/me/openai-key/validate", {
        method: "POST",
        headers: rateLimitHeaders,
        body: JSON.stringify({ openaiApiKey: rateLimitKey }),
      });
      assert.equal(response.status, 400);
    }
    const blocked = await app.request("/api/v1/me/openai-key/validate", {
      method: "POST",
      headers: rateLimitHeaders,
      body: JSON.stringify({ openaiApiKey: rateLimitKey }),
    });
    assert.equal(blocked.status, 429);
    assert.deepEqual(await blocked.json(), {
      ok: false,
      error: "Too many validation attempts. Try again shortly.",
    });
    assert.equal(outbound.length - outboundBeforeRateLimit, 10);
    assert.ok(
      outbound.every(
        ({ url, body }) =>
          url === "https://api.openai.com/v1/models" && body === undefined,
      ),
    );
  } finally {
    globalThis.fetch = originalFetch;
    await cleanup();
  }
});

test("server-provided key availability is truthful without returning the credential or deleting the server key", async () => {
  const { app, db, env, cleanup } = await createHarness();
  const serverKey = fakeOpenAiKey("server-configured");
  env.openaiApiKey = serverKey;
  try {
    const headers = await authHeaders(db, "server-key-learner");
    const settings = await app.request("/api/v1/me/settings", { headers });
    assert.equal(settings.status, 200);
    const body = await settings.json();
    assert.equal(body.hasOpenAiKey, true);
    assert.equal(body.hasPersonalOpenAiKey, false);
    assert.equal(body.hasServerOpenAiKey, true);
    assert.equal(JSON.stringify(body).includes(serverKey), false);
    const removed = await app.request("/api/v1/me/openai-key", {
      method: "DELETE",
      headers,
    });
    assert.equal(removed.status, 200);
    assert.equal((await removed.json()).hasOpenAiKey, true);
    assert.equal(env.openaiApiKey, serverKey);
    const current = resolveEnv({ ENV: "test" });
    assert.equal(current.openaiTtsModel, "gpt-live-1.2");
    assert.equal(current.openaiTtsFormat, "wav");
    assert.equal(current.openaiTtsVoice, "gleam");
  } finally {
    await cleanup();
  }
});

test("guided OpenAI setup verifies access before replacing the key and activating cloud practice", async () => {
  const { app, db, env, cleanup } = await createHarness();
  const account = "guided-openai-setup";
  const originalFetch = globalThis.fetch;
  try {
    const headers = await authHeaders(db, account);
    await saveKey(app, db, account, ownerKey);
    const readStored = async () =>
      (
        await db
          .select()
          .from(userSettings)
          .where(eq(userSettings.user_id, account))
      )[0];
    const before = await readStored();
    const required = ["gpt-6.2-sol", "gpt-transcribe", env.openaiTtsModel];
    let reply = new Response(null, { status: 401 });
    globalThis.fetch = async (url, init) => {
      assert.equal(String(url), "https://api.openai.com/v1/models");
      assert.equal(
        new Headers(init?.headers).get("authorization"),
        `Bearer ${otherKey}`,
      );
      assert.equal(init?.redirect, "manual");
      assert.ok(init?.signal);
      return reply;
    };

    const connect = () =>
      app.request("/api/v1/me/openai-key/connect", {
        method: "PUT",
        headers,
        body: JSON.stringify({
          openaiApiKey: otherKey,
        }),
      });

    const rejected = await connect();
    assert.equal(rejected.status, 400);
    assert.deepEqual(await rejected.json(), { code: "rejected" });
    assert.deepEqual(await readStored(), before);

    reply = Response.redirect("https://example.invalid/", 307);
    const redirected = await connect();
    assert.equal(redirected.status, 400);
    assert.deepEqual(await redirected.json(), { code: "unavailable" });
    assert.deepEqual(await readStored(), before);

    reply = Response.json({ data: [{ id: required[0] }, { id: required[1] }] });
    const missing = await connect();
    assert.equal(missing.status, 400);
    assert.deepEqual(await missing.json(), { code: "models_unavailable" });
    assert.deepEqual(await readStored(), before);

    reply = Response.json({ data: required.map((id) => ({ id })) });
    const connected = await connect();
    assert.equal(connected.status, 200);
    const result = await connected.json();
    assert.equal(result.aiMode, "openai_only");
    assert.equal(result.hasPersonalOpenAiKey, true);
    assert.equal(JSON.stringify(result).includes(otherKey), false);

    const after = await readStored();
    assert.equal(after.ai_mode, "openai_only");
    assert.ok(after.openai_key_ciphertext && after.openai_key_iv);
    assert.equal(
      await decryptOpenAiKey(encryptionSecret, {
        ciphertextB64: after.openai_key_ciphertext,
        ivB64: after.openai_key_iv,
      }),
      otherKey,
    );
  } finally {
    globalThis.fetch = originalFetch;
    await cleanup();
  }
});

test("selecting the Studio connection preserves the saved desktop gateway", async () => {
  const { app, db, cleanup } = await createHarness();
  try {
    const headers = await authHeaders(db, "mode-only-setup");
    const chosenOrigin = "http://localhost:34912";
    const update = (body: Record<string, unknown>) =>
      app.request("/api/v1/me/settings", {
        method: "PUT",
        headers,
        body: JSON.stringify(body),
      });
    assert.equal(
      (await update({ aiMode: "local_only", localAiBaseUrl: chosenOrigin }))
        .status,
      200,
    );
    const studio = await update({ aiMode: "openai_only" });
    assert.equal(studio.status, 200);
    assert.equal((await studio.json()).localAiBaseUrl, chosenOrigin);
  } finally {
    await cleanup();
  }
});

test("guided setup binds the chosen OpenAI source to current account settings", async () => {
  const { app, db, env, cleanup } = await createHarness();
  env.openaiApiKey = fakeOpenAiKey("shared-test");
  const userId = "guided-connection-source";
  try {
    const headers = await authHeaders(db, userId);
    const select = (body: unknown) =>
      app.request("/api/v1/me/settings", {
        method: "PUT",
        headers,
        body: JSON.stringify(body),
      });
    const source = (openAiKeySource: "personal" | "studio") =>
      select({ aiMode: "openai_only", openAiKeySource });
    const get = async () =>
      (await app.request("/api/v1/me/settings", { headers })).json();
    const getStored = async () =>
      (
        await db
          .select()
          .from(userSettings)
          .where(eq(userSettings.user_id, userId))
      )[0];

    const absent = await source("personal");
    assert.equal(absent.status, 409);
    assert.deepEqual(await absent.json(), { code: "OPENAI_SOURCE_CHANGED" });
    assert.equal((await get()).aiMode, "local_prefer");

    assert.equal((await source("studio")).status, 200);
    assert.equal((await select({ aiMode: "local_only" })).status, 200);
    assert.equal((await saveKey(app, db, userId, ownerKey)).status, 200);
    const before = await getStored();
    const staleStudio = await source("studio");
    assert.equal(staleStudio.status, 409);
    assert.deepEqual(await staleStudio.json(), {
      code: "OPENAI_SOURCE_CHANGED",
    });
    assert.deepEqual(await getStored(), before);
    const both = await get();
    assert.equal(both.hasPersonalOpenAiKey, true);
    assert.equal(both.hasServerOpenAiKey, true);
    assert.equal((await source("personal")).status, 200);
    assert.equal((await get()).aiMode, "openai_only");
    assert.equal(
      (await getStored()).openai_key_ciphertext,
      before.openai_key_ciphertext,
    );

    assert.equal(
      (await select({ aiMode: "local_only", openAiKeySource: "studio" }))
        .status,
      400,
    );
    assert.equal((await select({ aiMode: "local_only" })).status, 200);
    env.openaiApiKey = "";
    const noServerKey = await source("studio");
    assert.equal(noServerKey.status, 409);
    assert.equal((await get()).aiMode, "local_only");
  } finally {
    await cleanup();
  }
});
