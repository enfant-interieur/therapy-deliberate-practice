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
  LEGACY_CREDIT_RATE_VERSION,
  STUDIO_CREDITS_MODE,
  type CreditCheckoutRequest,
  studioCreditWalletSchema,
  publicCreditPacksSchema,
  practiceCeilingMicros,
  practiceComputeNanos,
  practicePriceMicros,
  type EvaluationInput,
} from "@deliberate/shared";
import { createApiApp, type ApiDependencies } from "../src/app";
import { resolveEnv, type EnvBindings, type RuntimeEnv } from "../src/env";
import {
  resolveCreditConfig,
  type CreditLedgerMode,
} from "../src/billing/creditConfig";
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
const essential = {
  packId: "essential",
  priceCents: 500,
  credits: 400,
} as const;
const essentialMicros = 4_000_000;
const afterRefundMicros = 3_200_000;
const quote = (inputMode: "typed" | "audio") => ({
  rateVersion: CREDIT_RATE_VERSION,
  maxMicros: practiceCeilingMicros(inputMode),
});
const usage = {
  inputTokens: 2_400,
  cachedInputTokens: 0,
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

const createHarness = async (
  context: TestContext,
  synthetic = true,
  ledgerMode: CreditLedgerMode = "test",
) => {
  const isLive = ledgerMode === "live";
  const checkoutSessionId = "cs_" + ledgerMode + "_example";
  const sharedKey = "shared-openai-fixture";
  const studioKey = "dedicated-openai-fixture";
  const returnOrigin = isLive
    ? "https://therapy.example.test"
    : "http://localhost";
  const directory = await mkdtemp(path.join(tmpdir(), "studio-credits-test-"));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const dbPath = path.join(directory, "app.sqlite");
  ensureSchema(dbPath);
  const db = createSqliteDb(dbPath);
  const bindings = {
    ...authTestBindings,
    AUTH_BASE_URL: returnOrigin,
    ...(isLive ? { OPENAI_API_KEY: sharedKey } : {}),
    STUDIO_CREDITS_MODE: ledgerMode,
    STRIPE_CREDITS_SECRET_KEY: "rk_" + ledgerMode + "_fixture",
    STRIPE_CREDITS_WEBHOOK_SECRET: signingSecret,
    STUDIO_CREDITS_OPENAI_API_KEY: studioKey,
    STUDIO_CREDITS_VARIABLE_COST_BPS: "500",
    STUDIO_CREDITS_FIXED_COST_USD_CENTS: "50",
  };
  const env = resolveEnv(bindings);
  assert.equal(env.studioCredits?.openAiKey, isLive ? studioKey : "");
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
    id: checkoutSessionId,
    livemode: isLive,
    mode: "payment",
    currency: "usd",
    amount_total: 500,
    payment_status: settlementConfirmed ? "paid" : "unpaid",
    payment_intent: settlementConfirmed ? "pi_fixture" : null,
    metadata: { studio_credit_order_id: orderId },
    url: "https://checkout.stripe.com/c/pay/" + checkoutSessionId,
  });

  const fetchStripe: typeof fetch = async (resource, init) => {
    const url = new URL(String(resource));
    assert.equal(url.origin, "https://api.stripe.com");
    if (url.pathname === "/v1/checkout/sessions") {
      calls.stripeCheckout += 1;
      const body = init?.body as URLSearchParams;
      assert.equal(body.get("allowed_payment_method_types[0]"), "card");
      assert.equal(body.has("payment_method_types[0]"), false);
      orderId = body.get("metadata[studio_credit_order_id]") ?? undefined;
      assert.equal(body.get("line_items[0][price_data][unit_amount]"), "500");
      assert.equal(
        body.get("line_items[0][price_data][product_data][name]"),
        "400 Practice Credits | Crédits de pratique",
      );
      assert.equal(
        body.get("payment_intent_data[metadata][studio_credit_order_id]"),
        orderId,
      );
      assert.equal(
        new Headers(init?.headers).get("Idempotency-Key"),
        "studio-credits-" + orderId,
      );
      assert.equal(new URL(body.get("success_url")!).origin, returnOrigin);
      return Response.json(session());
    }
    if (url.pathname === "/v1/checkout/sessions/" + checkoutSessionId)
      return Response.json(session());
    if (url.pathname === "/v1/payment_intents/pi_fixture")
      return Response.json({
        id: "pi_fixture",
        amount: 500,
        amount_received: 500,
        currency: "usd",
        livemode: isLive,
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
      assert.equal(
        config.openai.apiKey,
        isLive ? sharedKey : "stripe-test-synthetic-only",
      );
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
      assert.equal(
        config.openai.apiKey,
        isLive ? sharedKey : "stripe-test-synthetic-only",
      );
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
  const makeApp = (runtime: RuntimeEnv) =>
    createApiApp({
      env: runtime,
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
  let app = makeApp(env);
  const reconfigure = (overrides: Partial<EnvBindings>) => {
    app = makeApp(resolveEnv({ ...bindings, ...overrides }));
  };
  const headers = await createManagedSessionHeaders(db, env, "learner-1");
  const otherHeaders = await createManagedSessionHeaders(db, env, "learner-2");
  const call = (
    route: string,
    body?: unknown,
    options: { other?: boolean; method?: string; owner?: string | null } = {},
  ) =>
    app.request(route, {
      method: options.method ?? (body ? "POST" : "GET"),
      headers: {
        ...(options.other ? otherHeaders : headers),
        ...((route.startsWith("/api/v1/me/credits") ||
          options.owner !== undefined) &&
        options.owner !== null
          ? {
              "X-Practice-Owner":
                options.owner ?? (options.other ? "learner-2" : "learner-1"),
            }
          : {}),
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  const pick = (other = false, mode = selectedMode as string) =>
    call("/api/v1/me/settings", { aiMode: mode }, { other, method: "PUT" });
  const wallet = async (orderId?: string) => {
    const path = orderId
      ? `/api/v1/me/credits?order=${orderId}`
      : "/api/v1/me/credits";
    const response = await call(path);
    assert.equal(response.status, 200);
    return studioCreditWalletSchema.parse(await response.json());
  };
  const initialOrderId = crypto.randomUUID();
  const checkout = (terms: Partial<CreditCheckoutRequest> = {}) =>
    call("/api/v1/me/credits/checkout", {
      ...essential,
      orderId: initialOrderId,
      ...terms,
    });
  const event = (
    type: string,
    settings: {
      bad?: boolean;
      live?: boolean;
      clock?: number;
      differentSession?: boolean;
      withoutPayment?: boolean;
    } = {},
  ) => {
    const content = JSON.stringify({
      livemode: settings.live ?? isLive,
      type,
      data: {
        object: {
          id: type.startsWith("checkout")
            ? settings.differentSession
              ? "cs_" + ledgerMode + "_other"
              : checkoutSessionId
            : "ch_fixture",
          payment_intent: settings.withoutPayment ? null : "pi_fixture",
          metadata: settings.withoutPayment
            ? {}
            : { studio_credit_order_id: orderId },
          payment_status: settings.withoutPayment
            ? "no_payment_required"
            : "paid",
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
    offers: () => app.request("/api/v1/credits/packs"),
    call,
    calls,
    pick,
    wallet,
    checkout,
    event,
    markPaid,
    paidRequest,
    initialOrderId,
    reconfigure,
    setCosts: (bps: string, fixed: string) => {
      reconfigure({
        STUDIO_CREDITS_VARIABLE_COST_BPS: bps,
        STUDIO_CREDITS_FIXED_COST_USD_CENTS: fixed,
      });
    },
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
  assert.equal(practiceCeilingMicros("typed"), 203_840);
  assert.equal(practiceCeilingMicros("audio"), 212_840);
  assert.equal(
    practicePriceMicros(practiceComputeNanos(usage, 16_000)),
    14_875,
  );
  assert.equal(
    practicePriceMicros(
      practiceComputeNanos({ ...usage, cachedInputTokens: 1_000 }, 16_000),
      LEGACY_CREDIT_RATE_VERSION,
    ),
    13_624,
  );
  assert.equal(countCreditAudioSamples(pcmWav(16_000), "audio/wav"), 16_000);
  assert.equal(countCreditAudioSamples(pcmWav(1_920_001), "audio/wav"), null);
  assert.equal(countCreditAudioSamples(pcmWav(100), "audio/ogg"), null);
});

test("pack grants reserve the full direct cost budget and five percent of each sale", () => {
  const config = {
    mode: "live",
    stripeKey: "rk_live_fixture",
    stripeWebhookSecret: signingSecret,
    openAiKey: "synthetic-only",
    authBaseUrl: "https://app.example.com",
  };
  const packs = resolveCreditConfig({
    ...config,
    variableCostBps: "500",
    fixedCostCents: "50",
  })!.packs;
  assert.deepEqual(packs, [
    { id: "essential", priceCents: 500, credits: 400 },
    { id: "practice", priceCents: 1_500, credits: 1_300 },
    { id: "workshop", priceCents: 3_000, credits: 2_650 },
  ]);
  for (const { priceCents, credits } of packs) {
    assert.equal(
      priceCents - credits - (priceCents * 0.05 + 50),
      priceCents * 0.05,
    );
  }
  const rounded = resolveCreditConfig({
    ...config,
    variableCostBps: "325",
    fixedCostCents: "30",
  })!.packs;
  assert.deepEqual(
    rounded.map((pack) => pack.credits),
    [428, 1346, 2722],
  );
  for (const variableCostBps of [undefined, "", "-2", "325.5", "10001"]) {
    assert.deepEqual(
      resolveCreditConfig({
        ...config,
        variableCostBps,
        fixedCostCents: "50",
      })?.packs,
      [],
    );
  }
  assert.deepEqual(
    resolveCreditConfig({
      ...config,
      variableCostBps: "500",
    })?.packs,
    [],
  );
  assert.deepEqual(
    resolveCreditConfig({
      ...config,
      variableCostBps: "500",
      fixedCostCents: "450",
    })?.packs,
    [],
  );
});

test("checkout rejects stale terms before creating an order and honors the saved offer on retry", async (context) => {
  const h = await createHarness(context);
  assert.equal((await h.pick()).status, 200);
  for (const terms of [{ priceCents: 499 }, { credits: 500 }]) {
    const stale = await h.checkout(terms);
    assert.equal(stale.status, 409);
    assert.deepEqual(await stale.json(), { code: "CREDIT_PACK_CHANGED" });
  }
  assert.equal(h.calls.stripeCheckout, 0);
  assert.equal(
    await h.db.get(sql`SELECT id FROM studio_credit_orders`),
    undefined,
  );

  assert.equal((await h.checkout()).status, 200);
  h.setCosts("550", "50");
  assert.equal((await h.wallet()).packs[0].credits, 397);
  assert.equal((await h.checkout()).status, 200);
  assert.equal(h.calls.stripeCheckout, 1);
  const changedOrder = await h.checkout({ credits: 397 });
  assert.equal(changedOrder.status, 409);
  assert.equal(h.calls.stripeCheckout, 1);
  assert.equal(
    (
      await h.db.get<{ granted_credits: number }>(
        sql`SELECT granted_credits FROM studio_credit_orders`,
      )
    )?.granted_credits,
    400,
  );
});

test("pausing purchases leaves signed payment confirmation and practice available", async (context) => {
  const h = await createHarness(context);
  assert.equal((await h.pick()).status, 200);
  assert.equal((await h.checkout()).status, 200);
  h.setCosts("", "50");
  const settings = await h.call("/api/v1/me/settings");
  assert.equal(settings.status, 200);
  assert.equal(
    ((await settings.json()) as { studioCreditPurchasesAvailable: boolean })
      .studioCreditPurchasesAvailable,
    false,
  );
  const paused = await h.checkout({ orderId: crypto.randomUUID() });
  assert.equal(paused.status, 503);
  assert.deepEqual(await paused.json(), { code: "CREDIT_CHECKOUT_PAUSED" });
  assert.equal((await h.checkout()).status, 200);
  assert.equal((await h.checkout({ credits: 397 })).status, 409);
  assert.equal(h.calls.stripeCheckout, 1);
  assert.deepEqual((await h.wallet()).packs, []);

  h.markPaid();
  assert.equal((await h.event("checkout.session.completed")).status, 200);
  assert.equal((await h.wallet()).balanceMicros, essentialMicros);
  assert.equal(
    (await h.call("/api/v1/practice/run", h.paidRequest())).status,
    200,
  );
  assert.equal(h.calls.evaluate, 1);
});

test("credit reads and checkout reject a missing or stale account before contacting Stripe", async (context) => {
  const h = await createHarness(context);
  assert.equal((await h.pick()).status, 200);
  assert.equal((await h.pick(true)).status, 200);
  for (const owner of [null, "learner-1"]) {
    const options = { other: true, owner };
    const summary = await h.call(
      "/api/v1/me/credits?order=" + h.initialOrderId,
      undefined,
      options,
    );
    const checkout = await h.call(
      "/api/v1/me/credits/checkout",
      { ...essential, orderId: h.initialOrderId },
      options,
    );
    for (const response of [summary, checkout]) {
      assert.equal(response.status, 403);
      assert.match(response.headers.get("cache-control") ?? "", /no-store/);
      assert.deepEqual(await response.json(), {
        code: "CREDIT_ACCOUNT_CHANGED",
      });
    }
  }
  assert.equal(h.calls.stripeCheckout, 0);
  const own = await h.call("/api/v1/me/credits", undefined, { other: true });
  assert.equal(own.status, 200);
  assert.match(own.headers.get("cache-control") ?? "", /no-store/);
  assert.equal((await h.checkout()).status, 200);
  assert.equal(h.calls.stripeCheckout, 1);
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
        { ...essential, orderId: h.initialOrderId },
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
  const purchased = await h.wallet(h.initialOrderId);
  assert.deepEqual(purchased.order, { id: h.initialOrderId, status: "paid" });
  assert.equal(purchased.balanceMicros, essentialMicros);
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
    essentialMicros - typed - spokenCost,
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
  const unconfirmed = await h.wallet(h.initialOrderId);
  assert.equal(unconfirmed.order?.status, "pending");
  assert.equal(unconfirmed.balanceMicros, 0);
  assert.equal(
    (await h.event("checkout.session.completed", { differentSession: true }))
      .status,
    503,
  );
  assert.equal((await h.event("checkout.session.completed")).status, 200);
  const partlyRefunded = await h.wallet(h.initialOrderId);
  assert.equal(partlyRefunded.order?.status, "partially_reversed");
  assert.equal(partlyRefunded.balanceMicros, afterRefundMicros);
  assert.equal(partlyRefunded.activity[0].amountMicros, essentialMicros);
  assert.equal(partlyRefunded.activity[0].reversalMicros, 800_000);

  const pausedRead = h.pauseNextRefundRead();
  const reconciliation = h.event("checkout.session.completed");
  try {
    await pausedRead.reached.promise;
    const reviewing = await h.wallet(h.initialOrderId);
    assert.equal(reviewing.order?.status, "in_review");
    assert.equal(reviewing.blocked, true);
  } finally {
    pausedRead.release.resolve();
  }
  assert.equal((await reconciliation).status, 200);

  h.setRefunds([
    { id: "re_one", amount: 100, status: "succeeded" },
    { id: "re_two", amount: 200, status: "pending" },
  ]);
  assert.equal((await h.event("refund.created")).status, 200);
  const held = await h.wallet(h.initialOrderId);
  assert.equal(held.order?.status, "in_review");
  assert.equal(held.blocked, true);
  h.setRefunds([
    { id: "re_one", amount: 100, status: "succeeded" },
    { id: "re_two", amount: 200, status: "failed" },
  ]);
  assert.equal((await h.event("refund.failed")).status, 200);
  const released = await h.wallet(h.initialOrderId);
  assert.equal(released.order?.status, "partially_reversed");
  assert.equal(released.blocked, false);
  assert.equal(released.balanceMicros, afterRefundMicros);

  h.setDisputes([{ id: "dp_one", amount: 500, status: "needs_response" }]);
  assert.equal((await h.event("charge.dispute.created")).status, 200);
  assert.equal((await h.wallet()).blocked, true);
  h.setDisputes([{ id: "dp_one", amount: 500, status: "won" }]);
  assert.equal((await h.event("charge.dispute.closed")).status, 200);
  assert.equal((await h.event("charge.dispute.created")).status, 200);
  assert.equal((await h.wallet()).blocked, false);
  assert.equal((await h.wallet()).balanceMicros, afterRefundMicros);

  h.setDisputes([{ id: "dp_two", amount: 500, status: "lost" }]);
  assert.equal((await h.event("charge.dispute.closed")).status, 200);
  const fullyReversed = await h.wallet(h.initialOrderId);
  assert.equal(fullyReversed.order?.status, "reversed");
  assert.equal(fullyReversed.balanceMicros, 0);
  assert.equal(fullyReversed.activity.length, 1);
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
    assert.equal(wallet.balanceMicros, afterRefundMicros);
    assert.equal(wallet.availableMicros, afterRefundMicros);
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
  assert.equal((await h.wallet()).balanceMicros, essentialMicros);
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
  assert.equal((await h.wallet()).availableMicros, essentialMicros);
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

test("webhook-only mode accepts signed live events while shared practice is available and paid access stays closed", async (context) => {
  const h = await createHarness(context, true, "live");
  h.reconfigure({ STUDIO_CREDITS_MODE: "webhook_only" });

  const settings = await (await h.call("/api/v1/me/settings")).json();
  assert.equal(settings.hasServerOpenAiKey, true);
  assert.equal(settings.studioCreditsAvailable, undefined);
  assert.equal((await h.pick()).status, 503);
  assert.equal((await h.call("/api/v1/me/credits")).status, 404);
  assert.equal((await h.checkout()).status, 404);
  assert.equal(
    (await h.call("/api/v1/practice/run", h.paidRequest())).status,
    503,
  );
  assert.equal((await h.pick(false, "openai_only")).status, 200);
  const sharedPractice = await h.call("/api/v1/practice/run", {
    session_item_id: "item-1",
    input_mode: "typed",
    transcript_text: "It is understandable to feel concerned.",
    mode: "openai_only",
  });
  assert.equal(sharedPractice.status, 200);

  const type = "checkout.session.completed";
  assert.equal((await h.event(type, { bad: true })).status, 400);
  assert.equal((await h.event(type, { live: false })).status, 400);
  const accepted = await h.event(type, { withoutPayment: true });
  assert.equal(accepted.status, 200);
  assert.deepEqual(await accepted.json(), { received: true });
  const rows = await h.db.get<{ orders: number; attempts: number }>(sql`
    SELECT (SELECT COUNT(*) FROM studio_credit_orders) AS orders,
           (SELECT COUNT(*) FROM studio_credit_attempts) AS attempts
  `);
  assert.deepEqual(rows, { orders: 0, attempts: 0 });
  assert.deepEqual(h.calls, { stripeCheckout: 0, evaluate: 1, transcribe: 0 });

  h.reconfigure({ STUDIO_CREDITS_MODE: "off" });
  assert.equal((await h.event(type)).status, 404);
});

test("a missing live OpenAI key closes paid access while signed refunds reconcile existing credits", async (context) => {
  const h = await createHarness(context, true, "live");
  assert.equal((await h.pick()).status, 200);
  assert.equal((await h.checkout()).status, 200);
  h.markPaid();
  assert.equal((await h.event("checkout.session.completed")).status, 200);
  assert.equal((await h.wallet()).balanceMicros, essentialMicros);

  h.reconfigure({ STUDIO_CREDITS_OPENAI_API_KEY: undefined });
  assert.equal((await h.call("/api/v1/me/credits")).status, 404);
  assert.equal((await h.checkout()).status, 404);
  assert.equal(
    (await h.call("/api/v1/practice/run", h.paidRequest())).status,
    503,
  );
  h.setRefunds([{ id: "re_fixture", status: "succeeded", amount: 100 }]);
  assert.equal((await h.event("refund.updated")).status, 200);
  const ledger = await getCreditAccount(h.db, "learner-1", "live");
  assert.equal(ledger.balanceMicros, afterRefundMicros);
  assert.deepEqual(h.calls, { stripeCheckout: 1, evaluate: 0, transcribe: 0 });
});

test("D1 migrates old grants and rates, rounds partial reversals and rolls back a late completion", async () => {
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
    await db.run(sql`
      INSERT INTO studio_credit_attempts
        (id, user_id, ledger_mode, session_item_id, input_mode, response_digest,
         rate_version, maximum_micros, state, created_at, expires_at)
      VALUES ('legacy', 'owner', 'test', 'item', 'typed', 'old-hash', ${LEGACY_CREDIT_RATE_VERSION},
        214032, 'held', ${Date.now()}, ${Date.now() + 60_000})
    `);
    const packMigration = readFileSync(
      new URL(
        "../../worker/migrations/0021_studio_credit_pack_grants.sql",
        import.meta.url,
      ),
      "utf8",
    );
    await handle.batch(
      packMigration
        .replace(/--.*$/gm, "")
        .split(";")
        .map((statement) => statement.trim())
        .filter(Boolean)
        .map((statement) => handle.prepare(statement)),
    );
    assert.equal(
      (await getCreditAccount(db, "owner", "test")).balanceMicros,
      5_000_000,
    );
    await db.run(sql`
      INSERT INTO studio_credit_orders
        (id, user_id, ledger_mode, pack_id, principal_cents, granted_credits, return_origin, created_at, paid_at, reversed_cents)
      VALUES ('new-order', 'another', 'test', 'practice', 1500, 1300, 'http://localhost',
        ${Date.now()}, ${Date.now()}, 1)
    `);
    assert.equal(
      (await getCreditAccount(db, "another", "test")).balanceMicros,
      13_000_000 - 8_667,
    );
    await db.run(
      sql`UPDATE studio_credit_orders SET reversed_cents = 1500 WHERE id = 'new-order'`,
    );
    assert.equal(
      (await getCreditAccount(db, "another", "test")).balanceMicros,
      0,
    );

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
    const legacy = await getCreditAttempt(db, "legacy");
    assert.ok(legacy);
    await db.run(
      sql`INSERT INTO attempts VALUES ('legacy', 'owner', 'item', NULL)`,
    );
    await complete(legacy);
    const legacyCharge = practicePriceMicros(
      modelCost,
      LEGACY_CREDIT_RATE_VERSION,
    );
    assert.equal(
      (await getCreditAttempt(db, "legacy"))?.charged_micros,
      legacyCharge,
    );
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
      5_000_000 - legacyCharge - practicePriceMicros(modelCost),
    );
    assert.equal(
      (await getCreditAccount(db, "owner", "live")).balanceMicros,
      0,
    );
  } finally {
    await worker.dispose();
  }
});

test("public offers match the account and site-funded checkout is explicitly selected", async (context) => {
  const h = await createHarness(context, true, "live");
  h.reconfigure({ STUDIO_CREDITS_OPENAI_API_KEY: undefined });
  assert.deepEqual(await (await h.offers()).json(), []);
  h.reconfigure({ STUDIO_CREDITS_KEY_SOURCE: "unknown" });
  assert.deepEqual(await (await h.offers()).json(), []);
  h.reconfigure({ STUDIO_CREDITS_KEY_SOURCE: "site", OPENAI_API_KEY: "" });
  assert.deepEqual(await (await h.offers()).json(), []);
  h.reconfigure({
    STUDIO_CREDITS_OPENAI_API_KEY: undefined,
    STUDIO_CREDITS_KEY_SOURCE: "site",
  });
  const publicResponse = await h.offers();
  assert.equal(publicResponse.headers.get("cache-control"), "no-store");
  const packs = await publicResponse.json();
  assert.deepEqual(packs, [
    { id: "essential", priceCents: 500, credits: 400 },
    { id: "practice", priceCents: 1500, credits: 1300 },
    { id: "workshop", priceCents: 3000, credits: 2650 },
  ]);
  assert.deepEqual(publicCreditPacksSchema.parse(packs), packs);
  const mismatch = await h.call(
    "/api/v1/me/settings",
    { aiMode: selectedMode },
    { method: "PUT", owner: "learner-2" },
  );
  assert.equal(mismatch.status, 403);
  assert.equal((await h.call("/api/v1/me/credits")).status, 404);
  assert.equal((await h.pick()).status, 200);
  assert.deepEqual((await h.wallet()).packs, packs);
  assert.equal((await h.checkout()).status, 200);
  assert.equal(h.calls.stripeCheckout, 1);
  assert.equal((await h.wallet()).balanceMicros, 0);
  h.reconfigure({ STUDIO_CREDITS_MODE: "webhook_only" });
  assert.deepEqual(await (await h.offers()).json(), []);
});
