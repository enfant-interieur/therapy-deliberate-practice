import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import {
  CREDIT_RATE_VERSION,
  STUDIO_CREDITS_MODE,
  practiceCeilingMicros,
  practiceComputeNanos,
  practicePriceMicros,
  type EvaluationInput,
} from "@deliberate/shared";
import { createApiApp, type ApiDependencies } from "../src/app";
import { resolveEnv } from "../src/env";
import { ensureSchema } from "../src/db/init";
import { createSqliteDb } from "../src/db/sqlite";
import {
  practiceSessions,
  practiceSessionItems,
  taskCriteria,
  taskExamples,
  tasks,
  users,
} from "../src/db/schema";
import { runAtomicMutation } from "../src/db/atomic";
import {
  getCreditAccount,
  getCreditAttempt,
  reserveCreditAttempt,
  stageCreditCost,
} from "../src/billing/creditLedger";
import { countCreditAudioSamples } from "../src/billing/creditAudio";
import { authTestBindings, createManagedSessionHeaders } from "./authFixture";

const signingSecret = "whsec_fixture_for_unit_tests";
const selectedMode = STUDIO_CREDITS_MODE;
const quote = (inputMode: "typed" | "audio") => ({
  rateVersion: CREDIT_RATE_VERSION,
  maxMicros: practiceCeilingMicros(inputMode),
});
const usage = {
  inputTokens: 2_400,
  cachedInputTokens: 1_000,
  outputTokens: 1_000,
};
const fixtureEvaluation = (input: EvaluationInput) => ({
  version: "2.0" as const,
  task_id: input.task.id,
  example_id: input.example.id,
  attempt_id: input.attempt_id,
  transcript: input.transcript,
  criterion_scores: [
    {
      criterion_id: "criteria-1",
      score: 4,
      rationale_short: "The synthetic response reflects the concern.",
    },
  ],
  overall: {
    score: 4,
    pass: true,
    summary_feedback: "The concern was reflected clearly.",
    what_to_improve_next: ["Wait before inviting another response."],
  },
  patient_reaction: { emotion: "warm" as const, intensity: 1 as const },
});

const pcmWav = (samples: number) => {
  const bytes = Buffer.alloc(44 + samples * 2);
  bytes.write("RIFF");
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write("WAVEfmt ", 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(16_000, 24);
  bytes.writeUInt32LE(32_000, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write("data", 36);
  bytes.writeUInt32LE(samples * 2, 40);
  return bytes.toString("base64");
};

const createHarness = async (context: TestContext, synthetic = true) => {
  const directory = await mkdtemp(path.join(tmpdir(), "studio-credits-test-"));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const dbPath = path.join(directory, "app.sqlite");
  ensureSchema(dbPath);
  const db = createSqliteDb(dbPath);
  const env = resolveEnv({
    ...authTestBindings,
    STUDIO_CREDITS_MODE: "test",
    STRIPE_CREDITS_SECRET_KEY: "rk_test_fixture",
    STRIPE_CREDITS_WEBHOOK_SECRET: signingSecret,
    STUDIO_CREDITS_OPENAI_API_KEY: "ignored-must-not-reach-a-provider",
  });
  assert.equal(env.studioCredits?.openAiKey, "");
  const now = Date.now();
  await db.insert(users).values({
    id: "learner-1",
    email: "learner-1@example.com",
    display_name: "Synthetic learner",
    created_at: now,
  });
  await db.insert(tasks).values({
    id: "task-1",
    slug: "task-1",
    title: "Synthetic reflection",
    description: "Practice empathy",
    skill_domain: "training",
    base_difficulty: 2,
    tags: [],
    language: "en",
    is_published: true,
    created_at: now,
    updated_at: now,
  });
  await db.insert(taskCriteria).values({
    id: "criteria-1",
    task_id: "task-1",
    label: "Reflection",
    description: "Reflect the concern",
    rubric: null,
    created_at: now,
    updated_at: now,
  });
  await db.insert(taskExamples).values({
    id: "example-1",
    task_id: "task-1",
    difficulty: 2,
    patient_text: "I am concerned about starting.",
    language: "en",
    created_at: now,
    updated_at: now,
  });
  await db.insert(practiceSessions).values({
    id: "session-1",
    user_id: "learner-1",
    mode: "single_task",
    source_task_id: "task-1",
    created_at: now,
  });
  await db.insert(practiceSessionItems).values({
    id: "item-1",
    session_id: "session-1",
    position: 0,
    task_id: "task-1",
    example_id: "example-1",
    target_difficulty: 2,
    created_at: now,
  });
  const calls = { stripeCheckout: 0, evaluate: 0, transcribe: 0 };
  let orderId: string | undefined;
  let settlementConfirmed = false;
  let refunds: RecurringReversal[] = [];
  let disputes: RecurringReversal[] = [];
  let refundGate:
    | {
        reached: PromiseWithResolvers<void>;
        release: PromiseWithResolvers<void>;
      }
    | undefined;
  let modelFailure: boolean = false;
  let evaluationWaiter: Promise<void> | undefined;
  const evaluationCalled = Promise.withResolvers<void>();
  type RecurringReversal = { id: string; amount: number; status: string };
  const session = () => ({
    id: "cs_test_example",
    livemode: false,
    mode: "payment",
    currency: "usd",
    amount_total: 500,
    payment_status: settlementConfirmed ? "paid" : "unpaid",
    payment_intent: settlementConfirmed ? "pi_fixture" : null,
    metadata: { studio_credit_order_id: orderId },
    url: "https://checkout.stripe.com/c/pay/cs_test_example",
  });

  const fetchStripe: typeof fetch = async (resource, init) => {
    const url = new URL(String(resource));
    assert.equal(url.origin, "https://api.stripe.com");
    if (url.pathname === "/v1/checkout/sessions") {
      calls.stripeCheckout += 1;
      const body = init?.body as URLSearchParams;
      orderId = body.get("metadata[studio_credit_order_id]") ?? undefined;
      assert.equal(body.get("line_items[0][price_data][unit_amount]"), "500");
      assert.equal(
        body.get("payment_intent_data[metadata][studio_credit_order_id]"),
        orderId,
      );
      assert.equal(
        new Headers(init?.headers).get("Idempotency-Key"),
        "studio-credits-" + orderId,
      );
      assert.equal(
        new URL(body.get("success_url")!).origin,
        "http://localhost",
      );
      return Response.json(session());
    }
    if (url.pathname === "/v1/checkout/sessions/cs_test_example")
      return Response.json(session());
    if (url.pathname === "/v1/payment_intents/pi_fixture")
      return Response.json({
        id: "pi_fixture",
        amount: 500,
        amount_received: 500,
        currency: "usd",
        livemode: false,
        status: "succeeded",
        latest_charge: "ch_fixture",
        metadata: { studio_credit_order_id: orderId },
      });
    assert.equal(url.searchParams.get("charge"), "ch_fixture");
    assert.ok(
      ["/v1/refunds", "/v1/disputes"].includes(url.pathname),
      url.pathname,
    );
    const isRefund = url.pathname === "/v1/refunds";
    const snapshot = (isRefund ? refunds : disputes).map((record) => ({
      ...record,
      charge: "ch_fixture",
      currency: "usd",
    }));
    if (isRefund && refundGate) {
      const gate = refundGate;
      refundGate = undefined;
      gate.reached.resolve();
      await gate.release.promise;
    }
    return Response.json({ has_more: false, data: snapshot });
  };

  const health = { local: false, openai: true };
  const providerOverrides: ApiDependencies["providerOverrides"] = {
    selectLlmProvider: async (config) => {
      assert.equal(config.openai.apiKey, "stripe-test-synthetic-only");
      return {
        health,
        provider: {
          kind: "openai",
          model: "gpt-6.2-sol",
          healthCheck: async () => true,
          parseExercise: async () => {
            throw new Error("unexpected parse");
          },
          translateTask: async () => {
            throw new Error("unexpected translation");
          },
          evaluateDeliberatePractice: async (input) => {
            calls.evaluate += 1;
            evaluationCalled.resolve();
            await evaluationWaiter;
            if (modelFailure) throw new Error("synthetic evaluation failure");
            config.onCreditUsage?.(usage);
            return fixtureEvaluation(input);
          },
        },
      };
    },
    selectSttProvider: async (config) => {
      assert.equal(config.openai.apiKey, "stripe-test-synthetic-only");
      return {
        health,
        provider: {
          kind: "openai",
          model: "gpt-transcribe",
          healthCheck: async () => true,
          transcribe: async (audio) => {
            calls.transcribe += 1;
            assert.equal(countCreditAudioSamples(audio, "audio/wav"), 16_000);
            return { text: "It is understandable to feel concerned." };
          },
        },
      };
    },
  };
  const app = createApiApp({
    env,
    db,
    fetchStripe,
    providerOverrides: synthetic ? providerOverrides : undefined,
    tts: {
      storage: {
        headObject: async () => ({ exists: false }),
        putObject: async () => ({}),
        getObject: async () => ({
          body: new Uint8Array(),
          contentType: "audio/wav",
        }),
      },
    },
  });
  const headers = await createManagedSessionHeaders(db, env, "learner-1");
  const otherHeaders = await createManagedSessionHeaders(db, env, "learner-2");
  const call = (
    route: string,
    body?: unknown,
    options: { other?: boolean; method?: string } = {},
  ) =>
    app.request(route, {
      method: options.method ?? (body ? "POST" : "GET"),
      headers: {
        ...(options.other ? otherHeaders : headers),
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  const pick = (other = false, mode = selectedMode as string) =>
    call("/api/v1/me/settings", { aiMode: mode }, { other, method: "PUT" });
  const wallet = async () => {
    const response = await call("/api/v1/me/credits");
    assert.equal(response.status, 200);
    return response.json() as Promise<{
      balanceMicros: number;
      availableMicros: number;
      blocked: boolean;
      activity: unknown[];
    }>;
  };
  const initialOrderId = crypto.randomUUID();
  const checkout = () =>
    call("/api/v1/me/credits/checkout", {
      packId: "essential",
      orderId: initialOrderId,
    });
  const event = (
    type: string,
    settings: {
      bad?: boolean;
      live?: boolean;
      clock?: number;
      differentSession?: boolean;
    } = {},
  ) => {
    const content = JSON.stringify({
      livemode: settings.live ?? false,
      type,
      data: {
        object: {
          id: type.startsWith("checkout")
            ? settings.differentSession
              ? "cs_test_other"
              : "cs_test_example"
            : "ch_fixture",
          payment_intent: "pi_fixture",
          metadata: { studio_credit_order_id: orderId },
          payment_status: "paid",
        },
      },
    });
    const timestamp = Math.floor((settings.clock ?? Date.now()) / 1_000);
    const signature = createHmac(
      "sha256",
      settings.bad ? "incorrect" : signingSecret,
    )
      .update(`${timestamp}.${content}`)
      .digest("hex");
    return app.request("/api/v1/billing/stripe/webhook", {
      method: "POST",
      body: content,
      headers: { "Stripe-Signature": `t=${timestamp},v1=${signature}` },
    });
  };
  const markPaid = () => {
    settlementConfirmed = true;
  };
  const paidRequest = (
    id = crypto.randomUUID(),
    inputMode = "typed" as "typed" | "audio",
  ) => ({
    session_item_id: "item-1",
    attempt_id: id,
    input_mode: inputMode,
    ...(inputMode === "typed"
      ? { transcript_text: "It is understandable to feel concerned." }
      : { audio: pcmWav(16_000), audio_mime: "audio/wav" }),
    credit_consent: quote(inputMode),
  });
  return {
    db,
    call,
    calls,
    pick,
    wallet,
    checkout,
    event,
    markPaid,
    paidRequest,
    initialOrderId,
    evaluationCalled,
    pauseNextRefundRead: () => {
      const gate = {
        reached: Promise.withResolvers<void>(),
        release: Promise.withResolvers<void>(),
      };
      refundGate = gate;
      return gate;
    },
    setRefunds: (rows: RecurringReversal[]) => {
      refunds = rows;
    },
    setDisputes: (rows: RecurringReversal[]) => {
      disputes = rows;
    },
    setProviderFailure: () => {
      modelFailure = true;
    },
    delayEvaluation: (promise: Promise<void>) => {
      evaluationWaiter = promise;
    },
  };
};

test("credit ceilings, cached tokens and recorded audio price are calculated in integers", () => {
  assert.equal(practiceCeilingMicros("typed"), 214_032);
  assert.equal(practiceCeilingMicros("audio"), 223_482);
  assert.equal(
    practicePriceMicros(practiceComputeNanos(usage, 16_000)),
    13_624,
  );
  assert.equal(countCreditAudioSamples(pcmWav(16_000), "audio/wav"), 16_000);
  assert.equal(countCreditAudioSamples(pcmWav(1_920_001), "audio/wav"), null);
  assert.equal(countCreditAudioSamples(pcmWav(100), "audio/ogg"), null);
});

test("signed checkout owns the purchase, tolerates duplicates and precedes one exact typed and spoken debit", async (context) => {
  const h = await createHarness(context);
  assert.equal((await h.call("/api/v1/me/credits")).status, 404);
  assert.equal((await h.pick()).status, 200);
  assert.equal((await h.pick(true)).status, 200);
  assert.equal((await h.checkout()).status, 200);
  assert.equal(
    (
      await h.call(
        "/api/v1/me/credits/checkout",
        { orderId: h.initialOrderId, packId: "essential" },
        { other: true },
      )
    ).status,
    409,
  );
  const badOrder = await h.call(
    "/api/v1/me/credits?order=" + h.initialOrderId,
    undefined,
    { other: true },
  );
  assert.equal(((await badOrder.json()) as { order: unknown }).order, null);
  const paid = h.paidRequest();
  const run = (body?: unknown) => h.call("/api/v1/practice/run", body);
  assert.equal((await run(paid)).status, 402);
  assert.equal(h.calls.evaluate, 0);
  h.markPaid();
  assert.equal(
    (await h.event("checkout.session.completed", { bad: true })).status,
    400,
  );
  assert.equal(
    (await h.event("checkout.session.completed", { live: true })).status,
    400,
  );
  assert.equal(
    (
      await h.event("checkout.session.completed", {
        clock: Date.now() - 1_000_000,
      })
    ).status,
    400,
  );
  assert.equal((await h.wallet()).balanceMicros, 0);
  for (let count = 0; count < 2; count += 1) {
    assert.equal((await h.event("checkout.session.completed")).status, 200);
  }
  assert.equal((await h.wallet()).balanceMicros, 5_000_000);
  const { credit_consent: _consent, ...withoutConsent } = paid;
  assert.equal((await run(withoutConsent)).status, 409);
  assert.equal(
    (
      await run({
        ...paid,
        credit_consent: { ...quote("typed"), maxMicros: 1 },
      })
    ).status,
    409,
  );
  assert.equal(h.calls.evaluate, 0);
  assert.equal(
    (await h.call("/api/v1/practice/run", paid, { other: true })).status,
    404,
  );

  const result = await run(paid);
  assert.equal(result.status, 200);
  const payload = (await result.json()) as {
    credit_receipt: { chargedMicros: number };
  };
  const typed = practicePriceMicros(practiceComputeNanos(usage, 0));
  assert.equal(payload.credit_receipt.chargedMicros, typed);
  assert.equal((await run(paid)).status, 200);
  assert.equal(
    (await run({ ...paid, transcript_text: "A different response" })).status,
    409,
  );
  assert.equal(h.calls.evaluate, 1);
  const paidStatusPath =
    "/api/v1/practice/credits/" + paid.attempt_id + "/check";
  assert.equal(
    (await h.call(paidStatusPath, { sessionItemId: "item-1" }, { other: true }))
      .status,
    404,
  );
  const status = await h.call(paidStatusPath, { sessionItemId: "item-1" });
  const saved = (await status.json()) as {
    status: string;
    response: { credit_receipt: { chargedMicros: number } };
  };
  assert.equal(saved.status, "saved");
  assert.equal(saved.response.credit_receipt.chargedMicros, typed);
  assert.equal(h.calls.evaluate, 1);

  const audio = h.paidRequest(crypto.randomUUID(), "audio");
  const spoken = await run(audio);
  assert.equal(spoken.status, 200);
  const spokenCost = practicePriceMicros(practiceComputeNanos(usage, 16_000));
  assert.equal(
    ((await spoken.json()) as { credit_receipt: { chargedMicros: number } })
      .credit_receipt.chargedMicros,
    spokenCost,
  );
  assert.equal(h.calls.transcribe, 1);
  assert.equal(h.calls.evaluate, 2);
  assert.equal(
    (await h.wallet()).balanceMicros,
    5_000_000 - typed - spokenCost,
  );

  assert.equal((await h.pick(false, "local_only")).status, 200);
  assert.equal((await h.call("/api/v1/me/credits")).status, 404);
  assert.equal((await run(h.paidRequest())).status, 409);
});

test("out-of-order reversals reconcile current Stripe state and release failed refunds or won disputes", async (context) => {
  const h = await createHarness(context);
  await h.pick();
  await h.checkout();
  h.markPaid();
  h.setRefunds([{ id: "re_one", amount: 100, status: "succeeded" }]);
  assert.equal((await h.event("charge.refunded")).status, 200);
  assert.equal((await h.wallet()).balanceMicros, 0);
  assert.equal(
    (await h.event("checkout.session.completed", { differentSession: true }))
      .status,
    503,
  );
  assert.equal((await h.event("checkout.session.completed")).status, 200);
  assert.equal((await h.wallet()).balanceMicros, 4_000_000);

  h.setRefunds([
    { id: "re_one", amount: 100, status: "succeeded" },
    { id: "re_two", amount: 200, status: "pending" },
  ]);
  assert.equal((await h.event("refund.created")).status, 200);
  assert.equal((await h.wallet()).blocked, true);
  h.setRefunds([
    { id: "re_one", amount: 100, status: "succeeded" },
    { id: "re_two", amount: 200, status: "failed" },
  ]);
  assert.equal((await h.event("refund.failed")).status, 200);
  assert.equal((await h.wallet()).blocked, false);
  assert.equal((await h.wallet()).balanceMicros, 4_000_000);

  h.setDisputes([{ id: "dp_one", amount: 500, status: "needs_response" }]);
  assert.equal((await h.event("charge.dispute.created")).status, 200);
  assert.equal((await h.wallet()).blocked, true);
  h.setDisputes([{ id: "dp_one", amount: 500, status: "won" }]);
  assert.equal((await h.event("charge.dispute.closed")).status, 200);
  assert.equal((await h.event("charge.dispute.created")).status, 200);
  assert.equal((await h.wallet()).blocked, false);
  assert.equal((await h.wallet()).balanceMicros, 4_000_000);

  h.setDisputes([{ id: "dp_two", amount: 500, status: "lost" }]);
  assert.equal((await h.event("charge.dispute.closed")).status, 200);
  assert.equal((await h.wallet()).balanceMicros, 0);
  assert.equal((await h.wallet()).activity.length, 1);
});

test(
  "overlapping Stripe deliveries never replace a newer reversal or lose a verified purchase",
  { timeout: 5_000 },
  async (context) => {
    const h = await createHarness(context);
    await h.pick();
    await h.checkout();
    h.markPaid();
    h.setDisputes([{ id: "dp_one", amount: 500, status: "needs_response" }]);
    const gate = h.pauseNextRefundRead();
    const olderPayment = h.event("checkout.session.completed");
    try {
      await gate.reached.promise;
      h.setRefunds([{ id: "re_new", amount: 100, status: "succeeded" }]);
      h.setDisputes([{ id: "dp_one", amount: 500, status: "won" }]);
      assert.equal((await h.event("charge.dispute.closed")).status, 200);
      assert.equal((await h.wallet()).balanceMicros, 0);
    } finally {
      gate.release.resolve();
    }
    assert.equal((await olderPayment).status, 200);
    const wallet = await h.wallet();
    assert.equal(wallet.balanceMicros, 4_000_000);
    assert.equal(wallet.availableMicros, 4_000_000);
    assert.equal(wallet.blocked, false);
    assert.equal(wallet.activity.length, 1);
  },
);

test("checking an unreceived attempt permits a retry without charging the delayed original", async (context) => {
  const h = await createHarness(context);
  await h.pick();
  await h.checkout();
  h.markPaid();
  await h.event("checkout.session.completed");
  const payload = h.paidRequest();
  const checkPath = "/api/v1/practice/credits/" + payload.attempt_id + "/check";
  assert.equal((await h.pick(true)).status, 200);
  assert.equal(
    (await h.call(checkPath, { sessionItemId: "item-1" }, { other: true }))
      .status,
    404,
  );
  const missing = await h.call(checkPath, { sessionItemId: "item-1" });
  assert.equal(missing.status, 200);
  assert.deepEqual(await missing.json(), { status: "retry" });
  assert.equal((await h.call("/api/v1/practice/run", payload)).status, 409);
  assert.equal(h.calls.evaluate, 0);
  assert.equal((await h.wallet()).balanceMicros, 5_000_000);
});

test("practice failures release their reservation while concurrent requests cannot start a second paid run", async (context) => {
  const h = await createHarness(context);
  await h.pick();
  await h.checkout();
  h.markPaid();
  await h.event("checkout.session.completed");
  h.setProviderFailure();
  const delayed = Promise.withResolvers<void>();
  h.delayEvaluation(delayed.promise);
  const paid = h.paidRequest();
  const first = h.call("/api/v1/practice/run", paid);
  try {
    await h.evaluationCalled.promise;
    assert.equal((await h.call("/api/v1/practice/run", paid)).status, 409);
    assert.equal(
      (await h.call("/api/v1/practice/run", h.paidRequest())).status,
      429,
    );
  } finally {
    delayed.resolve();
  }
  assert.equal((await first).status, 422);
  assert.equal((await h.wallet()).availableMicros, 5_000_000);
  assert.equal((await h.call("/api/v1/practice/run", paid)).status, 409);
  assert.equal(h.calls.evaluate, 1);
});

test("test payment configuration without synthetic adapters cannot run paid inference", async (context) => {
  const h = await createHarness(context, false);
  assert.equal((await h.pick()).status, 503);
  assert.equal(
    (await h.call("/api/v1/practice/run", h.paidRequest())).status,
    503,
  );
  assert.equal((await h.event("checkout.session.completed")).status, 404);
  assert.deepEqual(h.calls, { stripeCheckout: 0, evaluate: 0, transcribe: 0 });
});

test("D1 uses current unexpired reservations and rolls back a late completion", async () => {
  const worker = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: "export default { fetch() { return new Response('ok'); } }",
      d1Databases: { DB: "studio-credits-d1" },
    }),
  );
  try {
    const handle = await worker.getD1Database("DB");
    await handle
      .prepare(
        "CREATE TABLE attempts (id TEXT PRIMARY KEY, user_id TEXT, session_item_id TEXT, completed_at INTEGER)",
      )
      .run();
    const migration = readFileSync(
      new URL(
        "../../worker/migrations/0020_studio_practice_credits.sql",
        import.meta.url,
      ),
      "utf8",
    );
    const triggerOffset = migration.indexOf("CREATE TRIGGER");
    const statements = migration
      .slice(0, triggerOffset)
      .replace(/--.*$/gm, "")
      .split(";")
      .map((line) => line.trim())
      .filter(Boolean);
    await handle.batch(
      [...statements, migration.slice(triggerOffset)].map((statement) =>
        handle.prepare(statement),
      ),
    );
    const db = drizzle(handle);
    await db.run(sql`
      INSERT INTO studio_credit_orders (id, user_id, ledger_mode, pack_id, principal_cents, return_origin, created_at, paid_at)
      VALUES ('order', 'owner', 'test', 'essential', 500, 'http://localhost', ${Date.now()}, ${Date.now()})
    `);
    const reserve = (id: string) =>
      reserveCreditAttempt(db, {
        id,
        userId: "owner",
        mode: "test",
        sessionItemId: "item",
        inputMode: "typed",
        digest: id + "-hash",
        rateVersion: CREDIT_RATE_VERSION,
        maximumMicros: practiceCeilingMicros("typed"),
      });
    const modelCost = practiceComputeNanos(usage, 0);
    const attemptsTable = sqliteTable("attempts", {
      id: text("id").primaryKey(),
      completed: integer("completed_at"),
    });
    const complete = (
      row: NonNullable<Awaited<ReturnType<typeof getCreditAttempt>>>,
    ) =>
      runAtomicMutation(db, (executor) => [
        stageCreditCost(executor, row, modelCost),
        executor
          .update(attemptsTable)
          .set({ completed: Date.now() })
          .where(eq(attemptsTable.id, row.id)),
      ]);
    const first = await reserve("old");
    assert.equal(first.kind, "reserved");
    if (first.kind !== "reserved") throw new Error("Expected a hold.");
    assert.equal((await reserve("competitor")).kind, "busy");
    await db.run(
      sql`INSERT INTO attempts VALUES ('old', 'owner', 'item', NULL), ('new', 'owner', 'item', NULL)`,
    );
    await db.run(
      sql`UPDATE studio_credit_attempts SET expires_at = ${Date.now() - 1000} WHERE id = 'old'`,
    );
    // Create the new hold before saving the new attempt, as the ordinary request does.
    await db.run(sql`DELETE FROM attempts WHERE id = 'new'`);
    const next = await reserve("new");
    assert.equal(next.kind, "reserved");
    if (next.kind !== "reserved")
      throw new Error("Expected a replacement hold.");
    await db.run(
      sql`INSERT INTO attempts VALUES ('new', 'owner', 'item', NULL)`,
    );
    await assert.rejects(complete(first.row), /credit|D1|query/i);
    assert.equal((await reserve("old")).kind, "retry");
    await complete(next.row);
    assert.equal((await reserve("new")).kind, "replay");
    assert.equal(
      (await getCreditAccount(db, "owner", "test")).balanceMicros,
      5_000_000 - practicePriceMicros(modelCost),
    );
    assert.equal(
      (await getCreditAccount(db, "owner", "live")).balanceMicros,
      0,
    );
  } finally {
    await worker.dispose();
  }
});
