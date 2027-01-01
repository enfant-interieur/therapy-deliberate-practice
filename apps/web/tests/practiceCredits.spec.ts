import path from "node:path";
import { test, type Page } from "@playwright/test";
import {
  CREDIT_RATE_VERSION,
  type CreditCheckoutStatus,
  type CreditPackOffer,
  practiceCeilingMicros,
} from "@deliberate/shared";
import type { UserSettings } from "../src/store/api";
import {
  createManagedSession,
  DEFAULT_GATEWAY_ORIGIN,
  expect,
  expectNoSeriousAccessibilityViolations,
  fulfillJson,
  installAuthenticatedBrowser,
} from "./fixtures";

const creditQuote = {
  typed: practiceCeilingMicros("typed"),
  audio: practiceCeilingMicros("audio"),
};
const packOffers: CreditPackOffer[] = [
  { id: "essential", priceCents: 500, credits: 400 },
  { id: "practice", priceCents: 1_500, credits: 1_300 },
  { id: "workshop", priceCents: 3_000, credits: 2_650 },
];
const syntheticTask = {
  id: "credit-task",
  slug: "credit-task",
  title: "Reflect a concern",
  description: "Reflect what the person is concerned about before moving on.",
  skill_domain: "Schema therapy",
  base_difficulty: 2,
  general_objective: null,
  tags: [],
  authors: [],
  language: "en",
  is_published: true,
  created_at: 1,
  updated_at: 1,
  criteria: [
    {
      id: "criterion-1",
      label: "Reflection",
      description: "Reflect the underlying concern.",
      rubric: {
        score_min: 0,
        score_max: 4,
        anchors: [
          { score: 0, meaning: "No reflection" },
          { score: 4, meaning: "Clear reflection" },
        ],
      },
    },
  ],
  examples: [],
  interaction_examples: [],
};
const item = {
  session_item_id: "credit-item",
  task_id: syntheticTask.id,
  example_id: "credit-cue",
  target_difficulty: 2,
  patient_text: "I am concerned about taking this step.",
};
const exampleOrder = "f5710aa6-3c1d-49a4-9384-2dfc07b777af";
const answer = "It is understandable to be concerned about taking this step.";
const portraitRequests = /patientScene|\/avatars\/|\.glb(?:\?|$)/;

const installCredits = async (
  page: Page,
  initial: UserSettings["aiMode"],
  balance = 0,
  { dismissAiSetup = false } = {},
) => {
  const auth = await installAuthenticatedBrowser(page, { dismissAiSetup });
  let settings: UserSettings = {
    aiMode: initial,
    studioCreditsAvailable: true,
    studioCreditPurchasesAvailable: true,
    localAiBaseUrl: DEFAULT_GATEWAY_ORIGIN,
    localSttUrl: null,
    localLlmUrl: null,
    storeAudio: false,
    hasOpenAiKey: initial === "openai_only",
    hasPersonalOpenAiKey: initial === "openai_only",
  };
  const calls = {
    settings: [] as unknown[],
    summary: 0,
    checkout: [] as unknown[],
    practice: [] as Record<string, unknown>[],
    checks: [] as Array<{ url: string; body: unknown }>,
  };
  let orderStatus: CreditCheckoutStatus = "pending";
  let accountBlocked = false;
  let loseNextReply = false;
  let savedFeedback: unknown;
  let nextCheckoutFailure: Promise<void> | undefined;
  let failNextFeedback = false;

  let currentBalance = balance;
  let reserved = 0;
  let unavailable = false;
  let currentPacks = packOffers;
  await page.route("**/api/v1/credits/packs", (route) =>
    fulfillJson(route, currentPacks),
  );
  await page.route("**/api/v1/me/settings", async (route) => {
    if (route.request().method() === "PUT") {
      const update = route.request().postDataJSON();
      calls.settings.push(update);
      settings = { ...settings, ...update };
    }
    return fulfillJson(route, settings);
  });
  await page.route(/\/api\/v1\/me\/credits(?:\?|$)/, (route) => {
    calls.summary += 1;
    if (unavailable)
      return fulfillJson(route, { error: "Temporarily unavailable" }, 503);
    const order = new URL(route.request().url()).searchParams.get("order");
    return fulfillJson(route, {
      balanceMicros: currentBalance,
      availableMicros: Math.max(0, currentBalance - reserved),
      blocked: accountBlocked,
      testMode: true,
      rateVersion: CREDIT_RATE_VERSION,
      maxAudioSeconds: 120,
      ceilingMicros: creditQuote,
      packs: currentPacks,
      activity: [],
      order: order ? { id: order, status: orderStatus } : null,
    });
  });
  await page.route("**/api/v1/me/credits/checkout", async (route) => {
    const payload = route.request().postDataJSON();
    calls.checkout.push(payload);
    if (nextCheckoutFailure) {
      const delay = nextCheckoutFailure;
      nextCheckoutFailure = undefined;
      await delay;
      return fulfillJson(route, { code: "CREDIT_CHECKOUT_UNAVAILABLE" }, 502);
    }
    const pack = currentPacks.find((offer) => offer.id === payload.packId);
    if (!currentPacks.length)
      return fulfillJson(route, { code: "CREDIT_CHECKOUT_PAUSED" }, 503);
    if (
      pack?.priceCents !== payload.priceCents ||
      pack?.credits !== payload.credits
    )
      return fulfillJson(route, { code: "CREDIT_PACK_CHANGED" }, 409);
    return fulfillJson(route, {
      checkoutUrl: "https://checkout.stripe.com/c/pay/cs_test_fixture",
      orderId: payload.orderId,
    });
  });
  await page.route(
    "https://checkout.stripe.com/c/pay/cs_test_fixture",
    (route) =>
      route.fulfill({
        contentType: "text/html",
        body: "<html lang='en'><title>Test Checkout</title><h1>Synthetic secure checkout</h1></html>",
      }),
  );
  await page.route("**/api/v1/tasks?*", (route) => fulfillJson(route, []));
  await page.route("**/api/v1/tasks/languages", (route) =>
    fulfillJson(route, { languages: [] }),
  );
  await page.route("**/api/v1/tasks/skill-domains", (route) =>
    fulfillJson(route, { skill_domains: [] }),
  );
  await page.route("**/api/v1/tasks/tags", (route) =>
    fulfillJson(route, { tags: [] }),
  );
  await page.route("**/api/v1/tasks/credit-task*", (route) =>
    fulfillJson(route, syntheticTask),
  );
  await page.route("**/api/v1/sessions?*", (route) =>
    fulfillJson(route, [
      {
        id: "credit-session",
        source_task_id: syntheticTask.id,
        mode: "single_task",
        created_at: 1,
        ended_at: null,
        item_count: 1,
        completed_count: 0,
        items: [item],
      },
    ]),
  );
  await page.route("**/api/v1/sessions/credit-session/attempts", (route) =>
    fulfillJson(route, []),
  );
  await page.route("**/api/v1/practice/patient-audio/**", (route) =>
    fulfillJson(route, {
      items: [],
      status: "pending",
    }),
  );
  await page.route("**/api/v1/practice/run", (route) => {
    const payload = route.request().postDataJSON();
    calls.practice.push(payload);
    if (failNextFeedback) {
      failNextFeedback = false;
      return fulfillJson(route, { code: "CREDIT_FEEDBACK_FAILED" }, 422);
    }
    const charge = payload.input_mode === "audio" ? 14_875 : 14_800;
    if (payload.credit_consent) currentBalance -= charge;
    const response = {
      requestId: "synthetic-practice",
      attemptId: payload.attempt_id,
      score_trust: "cloud_trusted",
      transcript: {
        text: answer,
        input_mode: payload.input_mode,
        provider: null,
        duration_ms: null,
      },
      ...(payload.credit_consent
        ? {
            credit_receipt: {
              chargedMicros: charge,
              computeNanos: charge * 1000,
              rateVersion: CREDIT_RATE_VERSION,
            },
          }
        : {}),
      scoring: {
        provider: { kind: "openai", model: "gpt-6.2-sol" },
        duration_ms: 1,
        evaluation: {
          version: "2.0",
          task_id: syntheticTask.id,
          example_id: item.example_id,
          attempt_id: payload.attempt_id,
          transcript: { text: answer },
          criterion_scores: [
            {
              criterion_id: "criterion-1",
              score: 4,
              rationale_short: "Reflects the concern.",
            },
          ],
          overall: {
            score: 4,
            pass: true,
            summary_feedback: "You reflected the concern.",
            what_to_improve_next: ["Pause after reflecting it."],
          },
          patient_reaction: { emotion: "warm", intensity: 1 },
        },
      },
    };
    savedFeedback = response;
    if (loseNextReply) {
      loseNextReply = false;
      return route.abort();
    }
    return fulfillJson(route, response);
  });
  await page.route("**/api/v1/practice/credits/*/check", (route) => {
    calls.checks.push({
      url: route.request().url(),
      body: route.request().postDataJSON(),
    });
    return fulfillJson(
      route,
      savedFeedback
        ? { status: "saved", response: savedFeedback }
        : { status: "retry" },
    );
  });
  return {
    auth,
    calls,
    setSettings: (update: Partial<UserSettings>) => {
      settings = { ...settings, ...update };
    },
    failCheckoutAfter: (delay: Promise<void>) => {
      nextCheckoutFailure = delay;
    },
    reserve: (amount: number) => {
      reserved = amount;
    },
    failSummary: (fail: boolean) => {
      unavailable = fail;
    },
    failNextAssessment: () => {
      failNextFeedback = true;
    },
    setPackOffers: (offers: CreditPackOffer[]) => {
      currentPacks = offers;
      settings.studioCreditPurchasesAvailable = offers.length > 0;
    },
    interruptNextResponse: () => {
      loseNextReply = true;
    },
    confirmOrder: () => {
      orderStatus = "paid";
      currentBalance = 4_000_000;
    },
    showOrder: (
      status: CreditCheckoutStatus,
      balance: number,
      blocked = false,
    ) => {
      orderStatus = status;
      currentBalance = balance;
      accountBlocked = blocked;
    },
  };
};

const takePreview = async (page: Page, name: string) => {
  if (process.env.CREDIT_PREVIEW_DIR) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      fullPage: true,
      path: path.join(process.env.CREDIT_PREVIEW_DIR, name),
      animations: "disabled",
    });
  }
};

test("new learners can choose Studio, select a pack, and see completion only when the account is credited", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const fixture = await installCredits(page, "local_prefer");
  fixture.auth.setAuthenticated(false);
  const session = createManagedSession();
  await page.route("**/api/auth/sign-up/email", (route) =>
    fulfillJson(route, {
      token: null,
      user: { ...session.user, emailVerified: false },
    }),
  );
  await page.route("**/api/auth/sign-in/email", (route) => {
    fixture.auth.setSession(session);
    return fulfillJson(route, { token: "fixture", user: session.user });
  });

  const setup = page.getByRole("dialog");
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(session.user.email);
  await page
    .getByLabel("Password", { exact: true })
    .fill("synthetic passphrase");
  await page
    .getByLabel("Confirm password", { exact: true })
    .fill("synthetic passphrase");
  await page
    .getByRole("button", { name: "Create an account", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Check your inbox" }),
  ).toBeVisible();
  await expect(setup).toHaveCount(0);

  await page.goto("/login?verified=1");
  await page.getByLabel("Email", { exact: true }).fill(session.user.email);
  await page
    .getByLabel("Password", { exact: true })
    .fill("synthetic passphrase");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(setup.getByRole("button", { name: "Studio AI" })).toBeVisible();
  await expect(
    setup.getByRole("button", { name: "Custom setup" }),
  ).toBeVisible();
  await expect(
    setup.getByText("Use the Studio’s AI with prepaid credits from US$5."),
  ).toBeVisible();
  if (process.env.AI_SETUP_PREVIEW_DIR) {
    await setup.screenshot({
      path: path.join(
        process.env.AI_SETUP_PREVIEW_DIR,
        "choose-studio-desktop.png",
      ),
      animations: "disabled",
    });
    await page.setViewportSize({ width: 360, height: 740 });
    await setup.screenshot({
      path: path.join(
        process.env.AI_SETUP_PREVIEW_DIR,
        "choose-studio-mobile.png",
      ),
      animations: "disabled",
    });
    await page.setViewportSize({ width: 1280, height: 900 });
  }
  await setup.getByRole("button", { name: "Studio AI" }).click();
  await expect(
    page.getByRole("heading", { name: "Practice Credits" }),
  ).toBeVisible();
  await expect(
    page.getByText("At least 18 spoken responses with feedback"),
  ).toBeVisible();
  expect(fixture.calls.settings).toEqual([{ aiMode: "studio_credits" }]);
  expect(fixture.calls.checkout).toHaveLength(0);
  await expect(page.getByText(/sets aside 5% to run the Studio/)).toBeVisible();
  await expectNoSeriousAccessibilityViolations(page);
  await takePreview(page, "practice-credits-desktop.png");
  await page.getByText("1,300 credits", { exact: true }).click();
  await expect(
    page.getByRole("radio", { name: /Practice.*1,300 credits/ }),
  ).toBeChecked();
  await page.getByRole("button", { name: /Continue to payment.*15/ }).click();
  await expect(
    page.getByRole("heading", { name: "Synthetic secure checkout" }),
  ).toBeVisible();
  expect(fixture.calls.checkout).toEqual([
    {
      packId: "practice",
      orderId: expect.any(String),
      priceCents: 1500,
      credits: 1300,
    },
  ]);

  await page.goto("/credits?checkout=cancelled&order=" + exampleOrder);
  await expect(page.getByText(/Checkout cancelled/)).toBeVisible();
  await page.goto("/credits?checkout=returned&order=" + exampleOrder);
  await expect(page.getByText("We’re confirming your payment.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Continue to payment/ }),
  ).toBeDisabled();
  await expect(page.getByText(/Payment confirmed/)).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Find an exercise" }),
  ).toHaveCount(0);
  fixture.confirmOrder();
  await page.getByRole("button", { name: "Check again" }).click();
  await expect(page.getByText(/Payment confirmed/)).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Find an exercise" }),
  ).toHaveAttribute("href", "/");
  await expect(
    page.getByRole("link", { name: "Practice Credits. Balance 400" }),
  ).toBeVisible();
  await expect(page.locator(".credit-counter-arrival img")).toHaveCount(4);
});

test("returning Studio learners can activate credits after an earlier dismissal and reopen the wallet from Settings", async ({
  page,
}) => {
  const fixture = await installCredits(page, "openai_only", 0, {
    dismissAiSetup: true,
  });
  fixture.setSettings({
    studioCreditsAvailable: false,
    studioCreditPurchasesAvailable: false,
    hasOpenAiKey: true,
    hasPersonalOpenAiKey: false,
    hasServerOpenAiKey: true,
  });
  const setup = page.getByRole("dialog");
  const manageCredits = page.getByRole("link", {
    name: "Manage Practice Credits",
  });
  await page.goto("/settings");
  await expect(
    page.getByText(/You’re using the Studio connection/),
  ).toBeVisible();
  await expect(setup).toHaveCount(0);
  await expect(manageCredits).toHaveCount(0);

  fixture.setSettings({
    studioCreditsAvailable: true,
    studioCreditPurchasesAvailable: true,
    hasOpenAiKey: false,
    hasServerOpenAiKey: false,
  });
  await page.reload();
  await setup.getByRole("button", { name: "Studio AI" }).click();
  await expect(page).toHaveURL(/\/credits$/);
  await expect(
    page.getByRole("heading", { name: "Practice Credits" }),
  ).toBeVisible();

  await page.goto("/settings");
  await expect(setup).toHaveCount(0);
  await expect(page.getByText("No key saved", { exact: true })).toBeVisible();
  await expect(manageCredits).toHaveAttribute("href", "/credits");
  await manageCredits.click();
  await expect(
    page.getByRole("heading", { name: "Practice Credits" }),
  ).toBeVisible();
  expect(fixture.calls.settings).toEqual([{ aiMode: "studio_credits" }]);
  expect(fixture.calls.checkout).toHaveLength(0);
});

test("old checkout links show the recorded outcome and only offer usable actions", async ({
  page,
}) => {
  const fixture = await installCredits(page, "studio_credits");
  const returned = `/credits?checkout=returned&order=${exampleOrder}`;
  const cancelled = `/credits?checkout=cancelled&order=${exampleOrder}`;
  const paymentButton = page.getByRole("button", {
    name: /Continue to payment/,
  });
  const nextStep = page.getByRole("link", { name: "Find an exercise" });

  fixture.showOrder("in_review", 4_000_000, true);
  await page.goto(cancelled);
  await expect(page.getByText(/This payment is under review/)).toBeVisible();
  await expect(page.getByText(/Spending is paused/)).toHaveCount(0);
  await expect(
    page.getByText(/Checkout cancelled|Payment confirmed/),
  ).toHaveCount(0);
  await expect(paymentButton).toBeDisabled();
  await expect(nextStep).toHaveCount(0);

  fixture.showOrder("partially_reversed", 3_200_000);
  await page.getByRole("button", { name: "Check again" }).click();
  await expect(page.getByText(/Payment adjusted/)).toBeVisible();
  await expect(
    page.getByText(/Checkout cancelled|Payment confirmed/),
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Practice Credits. Balance 320" }),
  ).toBeVisible();
  await expect(paymentButton).toBeEnabled();

  fixture.showOrder("reversed", 0);
  await page.goto(returned);
  await expect(page.getByText(/Payment reversed/)).toBeVisible();
  await expect(page.getByText(/Payment confirmed/)).toHaveCount(0);
  await expect(nextStep).toHaveCount(0);
  await takePreview(page, "practice-credits-reversed.png");

  fixture.showOrder("paid", 4_000_000, true);
  await page.goto(cancelled);
  await expect(
    page.getByText("Payment confirmed. Your credits were added."),
  ).toBeVisible();
  await expect(page.getByText(/Spending is paused/)).toBeVisible();
  await expect(paymentButton).toBeDisabled();
  await expect(nextStep).toHaveCount(0);
  expect(fixture.calls.checkout).toHaveLength(0);
});

test("the French mobile wallet fits at 360 px and has a reduced-motion state", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 820 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => localStorage.setItem("i18nextLng", "fr"));
  const fixture = await installCredits(page, "studio_credits");
  fixture.confirmOrder();
  await page.goto("/credits?checkout=returned&order=" + exampleOrder);
  await expect(
    page.getByRole("heading", { name: "Crédits de pratique" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Passer au paiement.*5/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Choisir un exercice", exact: true }),
  ).toBeVisible();
  const artwork = page.locator(".credit-hero img").first();
  expect(
    await artwork.evaluate(async (image: HTMLImageElement) => {
      await image.decode();
      return new URL(image.currentSrc).pathname;
    }),
  ).toBe("/credits/porcelain-counter.webp");
  expect(
    await page
      .locator(".credit-counter-arrival img")
      .first()
      .evaluate((element) => getComputedStyle(element).animationName),
  ).toBe("none");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  await expectNoSeriousAccessibilityViolations(page);
  await takePreview(page, "practice-credits-mobile.png");
});

test("keyboard selection updates the amount, and retrying a slow checkout keeps the same order", async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 900 });
  const fixture = await installCredits(page, "studio_credits");
  const failure = Promise.withResolvers<void>();
  fixture.failCheckoutAfter(failure.promise);
  await page.goto("/credits");
  const essential = page.getByRole("radio", { name: /Essential.*400 credits/ });
  await essential.focus();
  await essential.press("ArrowDown");
  await expect(
    page.getByRole("radio", { name: /Practice.*1,300 credits/ }),
  ).toBeChecked();
  const checkout = page.getByRole("button", {
    name: /Continue to payment.*15/,
  });
  await expect(checkout).toBeEnabled();
  await takePreview(page, "choose-pack-medium.png");
  await checkout.press("Enter");
  await expect(
    page.getByRole("button", { name: "Opening secure checkout…" }),
  ).toBeDisabled();
  await expect.poll(() => fixture.calls.checkout.length).toBe(1);
  failure.resolve();
  await expect(page.getByRole("alert")).toContainText(
    "We couldn’t open checkout",
  );
  await expect(checkout).toBeEnabled();
  await checkout.click();
  await expect(
    page.getByRole("heading", { name: "Synthetic secure checkout" }),
  ).toBeVisible();
  expect(fixture.calls.checkout).toHaveLength(2);
  expect(fixture.calls.checkout[1]).toEqual(fixture.calls.checkout[0]);
});

test("a slow Stripe navigation stays on the same pack and session", async ({
  page,
}) => {
  const fixture = await installCredits(page, "studio_credits");
  const stripeUrl = "https://checkout.stripe.com/c/pay/cs_test_fixture";
  const navigationStarted = Promise.withResolvers<void>();
  const documentReady = Promise.withResolvers<void>();
  await page.route(stripeUrl, async (route) => {
    navigationStarted.resolve();
    await documentReady.promise;
    return route.fulfill({
      contentType: "text/html",
      body: "<html lang='en'><title>Test Checkout</title><h1>Synthetic secure checkout</h1></html>",
    });
  });
  let handoffState: unknown;
  page.on("console", (message) => {
    const prefix = "checkout-handoff:";
    if (message.text().startsWith(prefix))
      handoffState = JSON.parse(message.text().slice(prefix.length));
  });
  await page.goto("/credits");
  const payment = page.getByRole("button", { name: /Continue to payment.*5/ });
  await expect(payment).toBeEnabled();
  await page.evaluate(() => {
    // A cross-origin navigation can pause commands to the old document.
    const observation = new MutationObserver(() => {
      const link =
        document.querySelector<HTMLAnchorElement>(".credit-checkout a");
      if (!link) return;
      console.log(
        "checkout-handoff:" +
          JSON.stringify({
            href: link.href,
            packLocked: document
              .querySelector('input[value="practice"]')
              ?.matches(":disabled"),
            canStartAnother: Boolean(
              document.querySelector(".credit-checkout button"),
            ),
          }),
      );
      observation.disconnect();
    });
    observation.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
    });
    document
      .querySelector<HTMLButtonElement>(".credit-checkout button")
      ?.click();
  });
  try {
    await navigationStarted.promise;
    await expect
      .poll(() => handoffState)
      .toEqual({ href: stripeUrl, packLocked: true, canStartAnother: false });
    expect(fixture.calls.checkout).toHaveLength(1);
  } finally {
    documentReady.resolve();
  }
  await expect(
    page.getByRole("heading", { name: "Synthetic secure checkout" }),
  ).toBeVisible();
  await page.goBack();
  await expect(
    page.getByRole("radio", { name: /Practice.*1,300 credits/ }),
  ).toBeEnabled();
});

test("a changed offer is shown for confirmation before the browser opens Stripe", async ({
  page,
}) => {
  const fixture = await installCredits(page, "studio_credits");
  await page.goto("/credits");
  await expect(
    page.getByRole("radio", { name: /Essential.*400 credits.*USD/ }),
  ).toBeChecked();
  fixture.setPackOffers([
    { ...packOffers[0], credits: 397 },
    ...packOffers.slice(1),
  ]);
  const checkout = page.getByRole("button", { name: /Continue to payment.*5/ });
  await checkout.click();
  await expect(page.getByRole("alert")).toContainText("This pack has changed");
  await expect(
    page.getByRole("radio", { name: /Essential.*397 credits/ }),
  ).toBeChecked();
  await expect(page).toHaveURL(/\/credits$/);
  expect(fixture.calls.checkout).toHaveLength(1);
  await checkout.click();
  await expect(
    page.getByRole("heading", { name: "Synthetic secure checkout" }),
  ).toBeVisible();
  expect(fixture.calls.checkout).toEqual([
    {
      packId: "essential",
      priceCents: 500,
      credits: 400,
      orderId: expect.any(String),
    },
    {
      packId: "essential",
      priceCents: 500,
      credits: 397,
      orderId: expect.any(String),
    },
  ]);
  const [first, second] = fixture.calls.checkout as Array<{ orderId: string }>;
  expect(first.orderId).not.toBe(second.orderId);
});

test("when sales pause the wallet keeps the balance and removes the payment action", async ({
  page,
}) => {
  const fixture = await installCredits(page, "studio_credits", 700_000);
  fixture.setPackOffers([]);
  await page.goto("/credits");
  await expect(
    page.getByRole("heading", {
      name: "Credit purchases are temporarily paused",
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Practice Credits. Balance 70" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Continue to payment/ }),
  ).toHaveCount(0);
  expect(fixture.calls.checkout).toHaveLength(0);
});

test("paused purchases do not appear as an available Studio setup", async ({
  page,
}) => {
  const fixture = await installCredits(page, "local_prefer");
  fixture.setPackOffers([]);
  await page.goto("/");
  const setup = page.getByRole("dialog");
  await expect(
    setup.getByRole("button", { name: "Custom setup" }),
  ).toBeVisible();
  await expect(setup.getByRole("button", { name: "Studio AI" })).toHaveCount(0);
  await expect(setup.getByText(/prepaid credits from US/)).toHaveCount(0);
});

test("written feedback discloses the maximum, submits the exact quote and draws no avatar by default", async ({
  page,
}) => {
  const fixture = await installCredits(page, "studio_credits", 700_000);
  const assets: string[] = [];
  page.on("request", (request) => {
    if (portraitRequests.test(request.url())) assets.push(request.url());
  });
  await page.goto("/practice/credit-task?session=credit-session");
  await page.getByRole("radio", { name: /^Type/ }).check();
  await page.getByLabel("Written response", { exact: true }).fill(answer);
  const action = page.getByRole("button", {
    name: "Get feedback · up to 20.39 credits",
  });
  await expect(action).toBeEnabled();
  expect(fixture.calls.practice).toHaveLength(0);
  expect(assets).toHaveLength(0);
  await action.click();
  expect(fixture.calls.practice).toEqual([
    expect.objectContaining({
      attempt_id: expect.any(String),
      input_mode: "typed",
      transcript_text: answer,
      credit_consent: { rateVersion: CREDIT_RATE_VERSION, maxMicros: 203_840 },
    }),
  ]);
  await expect(
    page.getByText("Feedback saved. 1.48 credits used."),
  ).toBeVisible();
});

test("a pending progress request cannot delay the balance after a paid attempt", async ({
  page,
}) => {
  const fixture = await installCredits(page, "studio_credits", 700_000);
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  let intercepted = false;
  await page.route("**/api/v1/me/progress", async (route) => {
    intercepted = true;
    await pending;
    await route.fallback();
  });
  try {
    await page.goto("/practice/credit-task?session=credit-session");
    await page.getByRole("radio", { name: /^Type/ }).check();
    await page.getByLabel("Written response", { exact: true }).fill(answer);
    await expect.poll(() => intercepted).toBe(true);
    await expect.poll(() => fixture.calls.summary).toBeGreaterThan(0);
    const before = fixture.calls.summary;
    await page
      .getByRole("button", { name: "Get feedback · up to 20.39 credits" })
      .click();
    await expect(
      page.getByText("Feedback saved. 1.48 credits used."),
    ).toBeVisible();
    await expect
      .poll(() => fixture.calls.summary, { timeout: 2500 })
      .toBeGreaterThan(before);
    expect(fixture.calls.practice).toHaveLength(1);
  } finally {
    release();
  }
});

const installSyntheticMicrophone = async (page: Page) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: async () => ({
          getTracks: () => [{ stop: () => undefined }],
        }),
      },
    });
    const wav = () => {
      const bytes = new ArrayBuffer(16_044);
      const view = new DataView(bytes);
      const putText = (offset: number, text: string) => {
        for (let index = 0; index < text.length; index += 1)
          view.setUint8(offset + index, text.charCodeAt(index));
      };
      putText(0, "RIFF");
      view.setUint32(4, bytes.byteLength - 8, true);
      putText(8, "WAVEfmt ");
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true);
      view.setUint16(22, 1, true);
      view.setUint32(24, 8_000, true);
      view.setUint32(28, 16_000, true);
      view.setUint16(32, 2, true);
      view.setUint16(34, 16, true);
      putText(36, "data");
      view.setUint32(40, 16_000, true);
      return new Blob([bytes], { type: "audio/wav" });
    };
    class Recorder {
      static isTypeSupported() {
        return true;
      }
      mimeType = "audio/wav";
      state = "inactive";
      ondataavailable: ((event: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start() {
        this.state = "recording";
      }
      stop() {
        this.state = "inactive";
        this.ondataavailable?.({ data: wav() });
        queueMicrotask(() => this.onstop?.());
      }
    }
    Object.defineProperty(window, "MediaRecorder", {
      configurable: true,
      value: Recorder,
    });
  });
};

test("spoken feedback sends no audio on stop and requires the displayed-price action", async ({
  page,
}) => {
  const fixture = await installCredits(page, "studio_credits", 700_000);
  await installSyntheticMicrophone(page);
  await page.goto("/practice/credit-task?session=credit-session");
  await expect(
    page.getByText(/Full feedback uses up to 21.29 credits/),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Start recording", exact: true })
    .click();
  const stop = page.getByRole("button", {
    name: "Stop recording",
    exact: true,
  });
  const menu = page.locator(".menu-trigger");
  const progress = page.locator(".xp-trigger");
  await expect(stop).toBeVisible();
  await expect(menu).toBeDisabled();
  await expect(progress).toBeDisabled();
  await stop.click();
  await expect(progress).toBeEnabled();
  await expect(menu).toBeEnabled();
  const action = page.getByRole("button", {
    name: "Transcribe and assess · up to 21.29 credits",
  });
  await expect(action).toBeEnabled();
  expect(fixture.calls.practice).toHaveLength(0);
  await action.click();
  await expect(
    page.getByText("Feedback saved. 1.4875 credits used."),
  ).toBeVisible();
  expect(fixture.calls.practice).toEqual([
    expect.objectContaining({
      input_mode: "audio",
      audio_mime: "audio/wav",
      credit_consent: { rateVersion: CREDIT_RATE_VERSION, maxMicros: 212_840 },
    }),
  ]);
  expect(
    Buffer.from(String(fixture.calls.practice[0].audio), "base64").readUInt32LE(
      24,
    ),
  ).toBe(16_000);
});

test("an interrupted spoken response can be recovered after reload and re-record without another charge", async ({
  page,
}) => {
  const fixture = await installCredits(page, "studio_credits", 700_000);
  fixture.interruptNextResponse();
  await installSyntheticMicrophone(page);
  await page.goto("/practice/credit-task?session=credit-session");
  const record = page.getByRole("button", {
    name: "Start recording",
    exact: true,
  });
  const stop = page.getByRole("button", {
    name: "Stop recording",
    exact: true,
  });
  const send = page.getByRole("button", {
    name: "Transcribe and assess · up to 21.29 credits",
  });
  const recovery = page.getByRole("button", { name: "Check feedback status" });
  await record.click();
  await stop.click();
  await send.click();
  await expect(recovery).toBeVisible();
  expect(fixture.calls.practice).toHaveLength(1);

  await page.reload();
  await expect(recovery).toBeVisible();
  await record.click();
  await stop.click();
  await expect(send).toBeDisabled();
  await recovery.click();
  await expect(
    page.getByText("Feedback saved. 1.4875 credits used."),
  ).toBeVisible();
  expect(fixture.calls.practice).toHaveLength(1);
  expect(fixture.calls.checks).toEqual([
    {
      url: expect.stringContaining(
        String(fixture.calls.practice[0].attempt_id),
      ),
      body: { sessionItemId: "credit-item" },
    },
  ]);
});

test("a provider failure leaves the response and balance available for a fresh retry", async ({
  page,
}) => {
  const fixture = await installCredits(page, "studio_credits", 700_000);
  fixture.failNextAssessment();
  await page.goto("/practice/credit-task?session=credit-session");
  await page.getByRole("radio", { name: /^Type/ }).check();
  const response = page.getByLabel("Written response", { exact: true });
  await response.fill(answer);
  const action = page.getByRole("button", {
    name: "Get feedback · up to 20.39 credits",
  });
  await action.click();
  await expect(
    page.getByText(
      "We couldn’t save your feedback. No credits were used. You can try again.",
    ),
  ).toBeVisible();
  await expect(response).toHaveValue(answer);
  await expect(
    page.getByRole("link", { name: "Practice Credits. Balance 70" }),
  ).toBeVisible();
  await action.click();
  await expect(
    page.getByText("Feedback saved. 1.48 credits used."),
  ).toBeVisible();
  expect(fixture.calls.practice).toHaveLength(2);
  expect(fixture.calls.practice[1].attempt_id).not.toBe(
    fixture.calls.practice[0].attempt_id,
  );
});

test("low credit offers a wallet link before submission", async ({ page }) => {
  const fixture = await installCredits(page, "studio_credits", 10_000);
  await page.goto("/practice/credit-task?session=credit-session");
  await page.getByRole("radio", { name: /^Type/ }).check();
  await page.getByLabel("Written response", { exact: true }).fill(answer);
  await expect(page.getByRole("link", { name: "Add credits" })).toHaveAttribute(
    "href",
    "/credits",
  );
  await expect(
    page.getByRole("button", { name: /Get feedback · up to/ }),
  ).toBeDisabled();
  expect(fixture.calls.practice).toHaveLength(0);
});

test("a personally funded learner keeps the ordinary practice action and never loads a wallet", async ({
  page,
}) => {
  const fixture = await installCredits(page, "openai_only");
  await page.goto("/practice/credit-task?session=credit-session");
  await page.getByRole("radio", { name: /^Type/ }).check();
  await page.getByLabel("Written response", { exact: true }).fill(answer);
  await expect(
    page.getByRole("link", { name: /Practice Credits/ }),
  ).toHaveCount(0);
  await expect(page.getByText(/Full feedback uses up to/)).toHaveCount(0);
  await page
    .getByRole("button", { name: "Evaluate written response", exact: true })
    .click();
  expect(fixture.calls.practice).toHaveLength(1);
  expect(fixture.calls.practice[0].credit_consent).toBeUndefined();
  expect(fixture.calls.summary).toBe(0);
});

test("holds reduce available spending and a failed refresh removes cached checkout actions", async ({
  page,
}) => {
  const fixture = await installCredits(page, "studio_credits", 700_000);
  fixture.reserve(150_000);
  await page.goto("/credits");
  await expect(
    page.getByRole("link", { name: "Practice Credits. Available 55" }),
  ).toBeVisible();
  await expect(
    page.getByText(/55 available. 15 temporarily reserved/),
  ).toBeVisible();
  await page.getByText("How many responses can I practise?").click();
  await expect(
    page.getByText(/cover 2 written responses or 2 recordings/),
  ).toBeVisible();
  await takePreview(page, "coverage-desktop.png");
  fixture.failSummary(true);
  await page.getByRole("button", { name: "Refresh balance" }).click();
  await expect(page.getByText("We couldn’t load your balance.")).toBeVisible();
  await expect(page.getByRole("main")).toHaveCount(1);
  await expect(
    page.getByRole("button", { name: /Continue to payment/ }),
  ).toHaveCount(0);
  fixture.failSummary(false);
  fixture.reserve(0);
  await page.getByRole("button", { name: "Check again" }).click();
  await expect(
    page.getByRole("button", { name: /Continue to payment/ }),
  ).toBeEnabled();
  await expect(
    page.getByRole("link", { name: "Practice Credits. Balance 70" }),
  ).toBeVisible();
  expect(fixture.calls.checkout).toHaveLength(0);
});

test("a hold or a paused store does not send the learner to buy more credits", async ({
  page,
}) => {
  const fixture = await installCredits(page, "studio_credits", 700_000);
  fixture.reserve(600_000);
  await page.goto("/practice/credit-task?session=credit-session");
  await expect(page.getByText(/Some credits are reserved/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Add credits" })).toHaveCount(0);
  fixture.showOrder("paid", 50_000);
  fixture.reserve(0);
  fixture.setPackOffers([]);
  await page.reload();
  await expect(page.getByText(/Purchases are paused/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Add credits" })).toHaveCount(0);
  expect(fixture.calls.practice).toHaveLength(0);
});

test("a failed wallet refetch requires refresh before retrying paid feedback", async ({
  page,
}) => {
  const fixture = await installCredits(page, "studio_credits", 700_000);
  fixture.failNextAssessment();
  await page.goto("/practice/credit-task?session=credit-session");
  await page.getByRole("radio", { name: /^Type/ }).check();
  await page.getByLabel("Written response", { exact: true }).fill(answer);
  const send = page.getByRole("button", { name: /Get feedback · up to/ });
  await expect(send).toBeEnabled();
  fixture.failSummary(true);
  await send.click();
  await expect(
    page.getByText(/Studio Credits are temporarily unavailable/),
  ).toBeVisible();
  await expect(send).toBeDisabled();
  expect(fixture.calls.practice).toHaveLength(1);
  fixture.failSummary(false);
  await page.getByRole("button", { name: "Check again", exact: true }).click();
  await expect(send).toBeEnabled();
  await expect(
    page.getByLabel("Written response", { exact: true }),
  ).toHaveValue(answer);
});

test("paid feedback survives denied local storage and a delayed balance failure", async ({
  page,
}) => {
  const fixture = await installCredits(page, "studio_credits", 700_000);
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new DOMException("storage unavailable", "SecurityError");
      },
    });
  });
  await page.goto("/practice/credit-task?session=credit-session");
  await page.getByRole("radio", { name: /^Type/ }).check();
  await page.getByLabel("Written response", { exact: true }).fill(answer);
  await expect(
    page.getByText(/browser couldn’t save this draft/),
  ).toBeVisible();
  fixture.failSummary(true);
  await page.getByRole("button", { name: /Get feedback · up to/ }).click();
  await expect(
    page.getByText("Feedback saved. 1.48 credits used."),
  ).toBeVisible();
  await expect.poll(() => fixture.calls.summary).toBeGreaterThan(1);
  expect(fixture.calls.practice).toHaveLength(1);
  expect(fixture.calls.practice[0].transcript_text).toBe(answer);
  const retry = page.getByRole("button", { name: "Check again", exact: true });
  await expect(retry).toBeVisible();
  fixture.failSummary(false);
  await retry.click();
  await expect(retry).toHaveCount(0);
  await expect(
    page.getByText("Feedback saved. 1.48 credits used."),
  ).toBeVisible();
  expect(fixture.calls.practice).toHaveLength(1);
});

test("a pending checkout cannot pull someone back from a different screen", async ({
  page,
}) => {
  await installCredits(page, "studio_credits");
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  let redirected = false;
  await page.route("https://checkout.stripe.com/**", (route) => {
    redirected = true;
    return route.abort();
  });
  await page.route("**/api/v1/me/credits/checkout", async (route) => {
    started.resolve();
    await release.promise;
    return fulfillJson(route, {
      checkoutUrl: "https://checkout.stripe.com/c/pay/cs_test_late",
    });
  });
  await page.goto("/credits");
  await page.getByRole("button", { name: /Continue to payment/ }).click();
  await started.promise;
  await page.getByRole("link", { name: "Back to exercises" }).click();
  await expect(page).toHaveURL(/\/$/);
  const result = page.waitForResponse("**/api/v1/me/credits/checkout");
  release.resolve();
  await result;
  await page.getByRole("searchbox").fill("reflect");
  await expect(page).toHaveURL(/q=reflect/);
  expect(redirected).toBe(false);
});

test("French phone coverage counts only available credits and updates at the two price boundaries", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 820 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => localStorage.setItem("i18nextLng", "fr"));
  const balance = 700_000;
  const fixture = await installCredits(page, "studio_credits", balance);
  fixture.reserve(150_000);
  await page.goto("/credits");
  await page.getByText(/Combien de réponses/).click();
  await expect(
    page.getByText(/55 disponibles. 15 temporairement réservés/),
  ).toBeVisible();
  await expect(
    page.getByText(/2 réponses écrites ou 2 enregistrements/),
  ).toBeVisible();
  await expectNoSeriousAccessibilityViolations(page);
  await takePreview(page, "coverage-mobile.png");
  const refresh = page.getByRole("button", { name: "Actualiser le solde" });
  fixture.reserve(balance - creditQuote.audio);
  await refresh.click();
  await expect(
    page.getByText(/1 réponse écrite ou 1 enregistrement\./),
  ).toBeVisible();
  fixture.reserve(balance - creditQuote.typed);
  await refresh.click();
  await expect(
    page.getByText(/1 réponse écrite\. Pour un enregistrement/),
  ).toBeVisible();
  fixture.reserve(balance - creditQuote.typed + 1);
  await refresh.click();
  await expect(page.getByText(/Il faut au moins/)).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBeLessThanOrEqual(1);
  expect(fixture.calls.checkout).toHaveLength(0);
});

test("an incomplete or zero price quote blocks checkout and paid feedback until a fresh quote arrives", async ({
  page,
}) => {
  const fixture = await installCredits(page, "studio_credits", 700_000);
  let healthy = false;
  await page.route(/\/api\/v1\/me\/credits(?:\?|$)/, (route) =>
    healthy
      ? route.fallback()
      : fulfillJson(route, {
          balanceMicros: 700_000,
          availableMicros: 700_000,
          blocked: false,
          testMode: true,
          rateVersion: CREDIT_RATE_VERSION,
          maxAudioSeconds: 120,
          ceilingMicros: { typed: 0, audio: creditQuote.audio },
          packs: packOffers,
          activity: [],
          order: null,
        }),
  );
  await page.goto("/credits");
  await expect(page.getByText("We couldn’t load your balance.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Continue to payment/ }),
  ).toHaveCount(0);
  await page.goto("/practice/credit-task?session=credit-session");
  await page.getByRole("radio", { name: /^Type/ }).check();
  const draft = page.getByLabel("Written response", { exact: true });
  await draft.fill(answer);
  await expect(
    page.getByText(/Studio Credits are temporarily unavailable/),
  ).toBeVisible();
  const submit = page.getByRole("button", { name: /Get feedback · up to/ });
  await expect(submit).toBeDisabled();
  healthy = true;
  await page.getByRole("button", { name: "Check again", exact: true }).click();
  await expect(submit).toBeEnabled();
  await expect(draft).toHaveValue(answer);
  expect(fixture.calls.checkout).toHaveLength(0);
  expect(fixture.calls.practice).toHaveLength(0);
});

test("a released hold is rechecked on focus and a top-up can be refreshed without losing the draft", async ({
  page,
}) => {
  const fixture = await installCredits(page, "studio_credits", 700_000);
  fixture.reserve(600_000);
  await page.goto("/practice/credit-task?session=credit-session");
  await page.getByRole("radio", { name: /^Type/ }).check();
  const draft = page.getByLabel("Written response", { exact: true });
  await draft.fill(answer);
  const send = page.getByRole("button", { name: /Get feedback · up to/ });
  await expect(send).toBeDisabled();
  await expect(page.getByText(/Some credits are reserved/)).toBeVisible();
  fixture.reserve(0);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(send).toBeEnabled();
  fixture.showOrder("paid", 100_000);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.getByRole("link", { name: "Add credits" })).toBeVisible();
  await expect(send).toBeDisabled();
  fixture.confirmOrder();
  await page.getByRole("button", { name: "Refresh balance" }).click();
  await expect(send).toBeEnabled();
  await expect(draft).toHaveValue(answer);
  expect(fixture.calls.practice).toHaveLength(0);
});

test("the header cannot pin an old balance and a stale account cannot complete checkout", async ({
  page,
}) => {
  const fixture = await installCredits(page, "studio_credits", 700_000);
  const reads: string[] = [];
  await page.route("**/api/v1/me/credits", (route) => {
    reads.push(route.request().headers()["x-practice-owner"]);
    return route.fallback();
  });
  await page.goto("/practice/credit-task?session=credit-session");
  await expect(
    page.getByRole("link", { name: "Practice Credits. Balance 70" }),
  ).toBeVisible();
  fixture.confirmOrder();
  await page.getByRole("link", { name: /Practice Credits. Balance/ }).click();
  await expect(
    page.getByRole("link", { name: "Practice Credits. Balance 400" }),
  ).toBeVisible();
  expect(reads.length).toBeGreaterThanOrEqual(2);
  expect(new Set(reads)).toEqual(new Set(["user-1"]));
  let expectedOwner: string | undefined;
  await page.route("**/api/v1/me/credits/checkout", (route) => {
    expectedOwner = route.request().headers()["x-practice-owner"];
    return fulfillJson(route, { code: "CREDIT_ACCOUNT_CHANGED" }, 403);
  });
  await page.getByRole("button", { name: /Continue to payment/ }).click();
  await expect(page.getByRole("alert")).toContainText(
    "signed-in account changed",
  );
  await expect(
    page.getByRole("button", { name: /Continue to payment/ }),
  ).toHaveCount(0);
  expect(expectedOwner).toBe("user-1");
  expect(fixture.calls.checkout).toHaveLength(0);
  await expect(page).toHaveURL(/\/credits$/);
  await page.getByRole("button", { name: "Reload page" }).click();
  await expect(
    page.getByRole("button", { name: /Continue to payment/ }),
  ).toBeEnabled();
});

for (const outcome of ["cancelled", "returned"] as const) {
  test(
    "after " +
      (outcome === "cancelled" ? "cancellation" : "payment") +
      ", the order returns its owner to the right exercise, origin and draft",
    async ({ page }) => {
      const fixture = await installCredits(page, "studio_credits", 10_000);
      const session = {
        id: "credit-session",
        source_task_id: syntheticTask.id,
        mode: "single_task",
        created_at: 1,
        ended_at: null,
        item_count: 1,
        completed_count: 0,
        items: [item],
      };
      const recent = {
        ...session,
        id: "new-session",
        created_at: 2,
        items: [
          {
            ...item,
            session_item_id: "new-item",
            patient_text: "A different turn.",
          },
        ],
      };
      await page.route("**/api/v1/sessions?*", (route) =>
        fulfillJson(route, [recent, session]),
      );
      await page.route("**/api/v1/sessions/new-session/attempts", (route) =>
        fulfillJson(route, []),
      );
      await page.goto(
        "/practice/credit-task?session=credit-session&from=today",
      );
      await page.getByRole("radio", { name: /^Type/ }).check();
      const draft = page.getByLabel("Written response", { exact: true });
      await draft.fill(answer);
      await page.getByRole("link", { name: "Add credits" }).click();
      const returnLink = page.getByRole("link", {
        name: "Return to your exercise",
      });
      await expect(returnLink).toHaveAttribute("href", "/practice/credit-task");
      await page.getByRole("button", { name: /Continue to payment/ }).click();
      await expect(
        page.getByRole("heading", { name: "Synthetic secure checkout" }),
      ).toBeVisible();
      const request = fixture.calls.checkout[0] as { orderId: string };
      expect(Object.keys(request).sort()).toEqual([
        "credits",
        "orderId",
        "packId",
        "priceCents",
      ]);
      expect(page.url()).not.toContain("credit-task");
      expect(page.url()).not.toContain("credit-session");
      if (outcome === "returned") fixture.confirmOrder();
      const landing = "/credits?checkout=" + outcome + "&order=";
      await page.goto(landing + exampleOrder);
      await expect(
        page.getByText(
          outcome === "returned" ? /Payment confirmed/ : /Checkout cancelled/,
        ),
      ).toBeVisible();
      await expect(returnLink).toHaveCount(0);
      await page.goto(landing + request.orderId);
      await expect(returnLink).toHaveAttribute("href", "/practice/credit-task");
      const cached = await page.evaluate(
        (key) => sessionStorage.getItem(key),
        "quoti.creditReturn." + request.orderId,
      );
      expect(cached).not.toContain(answer);
      await returnLink.click();
      await expect(page).toHaveURL(/\/practice\/credit-task$/);
      await expect(draft).toHaveValue(answer);
      await expect(page.locator('a[href="/today"]')).toBeVisible();
      expect(fixture.calls.practice).toHaveLength(0);
    },
  );
}

test("unavailable tab storage leaves checkout and the normal post-payment library link usable", async ({
  page,
}) => {
  const fixture = await installCredits(page, "studio_credits", 10_000);
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith("quoti.creditReturn."))
        throw new DOMException("Storage disabled", "SecurityError");
      return original.call(this, key, value);
    };
  });
  await page.goto("/practice/credit-task?session=credit-session");
  await page.getByRole("link", { name: "Add credits" }).click();
  await expect(
    page.getByRole("link", { name: "Return to your exercise" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Continue to payment/ }).click();
  await expect(
    page.getByRole("heading", { name: "Synthetic secure checkout" }),
  ).toBeVisible();
  const { orderId } = fixture.calls.checkout[0] as { orderId: string };
  fixture.confirmOrder();
  await page.goto("/credits?checkout=returned&order=" + orderId);
  await expect(page.getByText(/Payment confirmed/)).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Find an exercise" }),
  ).toHaveAttribute("href", "/");
  await expect(
    page.getByRole("link", { name: "Return to your exercise" }),
  ).toHaveCount(0);
  expect(fixture.calls.checkout).toHaveLength(1);
});

test("signed-in phone header keeps XP, credits, account and drawer usable at 320 px in French", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 670 });
  await installCredits(page, "studio_credits", 13000000, {
    dismissAiSetup: true,
  });
  await page.addInitScript(() => localStorage.setItem("i18nextLng", "fr"));
  await page.goto("/credits");
  const bar = page.locator(".xp-trigger");
  const menu = page.locator(".menu-trigger");
  await expect(bar).toHaveAccessibleName(/0 XP/);
  const header = page.locator("header.studio-header");
  await expect(header.getByRole("link", { name: /crédits/i })).toBeVisible();
  const targets = await header
    .locator("a:visible,button:visible")
    .evaluateAll((nodes) =>
      nodes.map((node) => {
        const { top, left, right, bottom } = node.getBoundingClientRect();
        return { top, left, right, bottom };
      }),
    );
  expect(targets.length).toBeGreaterThanOrEqual(5);
  for (const [i, target] of targets.entries()) {
    expect(target.left).toBeGreaterThanOrEqual(-1);
    expect(target.right).toBeLessThanOrEqual(321);
    for (const b of targets.slice(i + 1)) {
      expect(
        Math.min(target.right, b.right) - Math.max(target.left, b.left) <= 1 ||
          Math.min(target.bottom, b.bottom) - Math.max(target.top, b.top) <= 1,
      ).toBeTruthy();
    }
  }
  await bar.click();
  await expect(page.locator(".xp-panel")).toBeVisible();
  await page.keyboard.press("Escape");
  await menu.click();
  await expect(page.locator("#practice-drawer")).toBeVisible();
});

test("the public shop keeps the selected pack through sign-in and waits for explicit activation and payment", async ({
  page,
}) => {
  const fixture = await installCredits(page, "local_prefer");
  fixture.auth.setAuthenticated(false);
  const session = createManagedSession();
  await page.route("**/api/auth/sign-in/email", (route) => {
    fixture.auth.setSession(session);
    return fulfillJson(route, { token: "fixture", user: session.user });
  });
  await page.goto("/");
  await page.locator(".credit-shop-link").click();
  await expect(
    page.getByRole("heading", { name: "Buy credits" }),
  ).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(3);
  await page.getByRole("radio", { name: /1,300 credits/ }).check();
  await expectNoSeriousAccessibilityViolations(page);
  expect(fixture.calls.summary).toBe(0);
  await page.getByRole("link", { name: "Sign in to buy credits" }).click();
  await page.getByLabel("Email", { exact: true }).fill(session.user.email);
  await page
    .getByLabel("Password", { exact: true })
    .fill("synthetic passphrase");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("radio", { name: /1,300 credits/ }),
  ).toBeChecked();
  expect(fixture.calls.settings).toEqual([]);
  const activation = page.waitForRequest(
    (req) => req.method() === "PUT" && req.url().endsWith("/me/settings"),
  );
  await page.getByRole("button", { name: /Use Studio credits/ }).click();
  expect((await activation).headers()["x-practice-owner"]).toBe(
    session.user.id,
  );
  await expect(
    page.getByRole("button", { name: /Continue to payment.*15.00/ }),
  ).toBeEnabled();
  expect(fixture.calls.checkout).toEqual([]);
  expect(fixture.calls.settings).toEqual([{ aiMode: "studio_credits" }]);
});

test("the French credit shop stays reachable on phones and never offers to pay when offers are paused", async ({
  page,
}) => {
  const fixture = await installCredits(page, "local_prefer");
  fixture.auth.setAuthenticated(false);
  await page.addInitScript(() => localStorage.setItem("i18nextLng", "fr"));
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/");
  await page.locator(".menu-trigger").click();
  await page
    .getByRole("dialog")
    .getByRole("link", { name: "Acheter des crédits" })
    .click();
  await expect(page.getByRole("radio")).toHaveCount(3);
  for (const width of [320, 360, 390, 430, 680, 715, 760, 815, 1024, 1280]) {
    await page.setViewportSize({ width, height: 780 });
    await page.locator(".credit-shop-link").click({ trial: true });
    await expect
      .poll(() =>
        page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        ),
      )
      .toBeLessThanOrEqual(1);
  }
  fixture.setPackOffers([]);
  await page.reload();
  await expect(page.getByRole("main").getByRole("status")).toContainText(
    /suspendu|pause|interrompu|indisponible/i,
  );
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(page.locator(".credit-pay")).toHaveCount(0);
  await expect(page.locator(".credit-shop-link")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Acheter des crédits" }),
  ).toHaveCount(0);
  await page.locator(".menu-trigger").click();
  const drawer = page.getByRole("dialog");
  await expect(drawer).toBeVisible();
  await expect(drawer.locator("a[href='/credits']")).toHaveCount(0);
  expect(fixture.calls.summary).toBe(0);
  expect(fixture.calls.checkout).toHaveLength(0);
});
