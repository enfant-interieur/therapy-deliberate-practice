import type { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import {
  CREDIT_MAX_AUDIO_SECONDS,
  CREDIT_RATE_VERSION,
  checkoutRequestSchema,
  STUDIO_CREDITS_MODE,
  practiceCeilingMicros,
} from "@deliberate/shared";
import type { ApiHonoEnv } from "../httpTypes";
import type { ApiDatabase } from "../db/types";
import type {
  StripeCreditWebhookConfig,
  StudioCreditConfig,
} from "./creditConfig";
import { getCreditAccount, getCreditActivity } from "./creditLedger";
import {
  applyStripeCreditEvent,
  getCreditCheckoutStatus,
  getOwnedCreditOrder,
  makeCreditCheckout,
  parseStripeCreditEvent,
} from "./stripeCredits";

export const registerStudioCreditRoutes = (
  app: Hono<ApiHonoEnv>,
  db: ApiDatabase,
  {
    learnerConfig: config,
    liveWebhook,
  }: {
    learnerConfig?: StudioCreditConfig;
    liveWebhook?: StripeCreditWebhookConfig;
  },
  getMode: (userId: string) => Promise<string | undefined>,
  fetchStripe: typeof fetch = fetch,
) => {
  // These are the same offers used by checkout. Never publish account,
  // order, key or merchant details to visitors.
  app.get("/api/v1/credits/packs", (c) => {
    c.header("Cache-Control", "no-store");
    return c.json(config?.packs ?? []);
  });

  app.get("/api/v1/me/credits", async (c) => {
    c.header("Cache-Control", "private, no-store");
    const user = c.get("user");
    if (!config) return c.notFound();
    // A cookie may have switched accounts since this tab showed the offer.
    if (c.req.header("X-Practice-Owner") !== user.id)
      return c.json({ code: "CREDIT_ACCOUNT_CHANGED" }, 403);
    if ((await getMode(user.id)) !== STUDIO_CREDITS_MODE) return c.notFound();
    const requestedOrder = z.uuid().safeParse(c.req.query("order"));
    const [account, activity, order] = await Promise.all([
      getCreditAccount(db, user.id, config.mode),
      getCreditActivity(db, user.id, config.mode),
      requestedOrder.success
        ? getOwnedCreditOrder(db, requestedOrder.data, user.id, config.mode)
        : undefined,
    ]);
    return c.json({
      ...account,
      activity,
      order: order
        ? { id: order.id, status: getCreditCheckoutStatus(order) }
        : null,
      testMode: config.mode === "test",
      rateVersion: CREDIT_RATE_VERSION,
      maxAudioSeconds: CREDIT_MAX_AUDIO_SECONDS,
      ceilingMicros: {
        typed: practiceCeilingMicros("typed"),
        audio: practiceCeilingMicros("audio"),
      },
      packs: config.packs,
    });
  });

  app.post(
    "/api/v1/me/credits/checkout",
    bodyLimit({
      maxSize: 2048,
      onError: (c) => c.json({ code: "CREDIT_CHECKOUT_INVALID" }, 413),
    }),
    async (c) => {
      c.header("Cache-Control", "private, no-store");
      const user = c.get("user");
      if (!config) return c.notFound();
      if (c.req.header("X-Practice-Owner") !== user.id)
        return c.json({ code: "CREDIT_ACCOUNT_CHANGED" }, 403);
      if ((await getMode(user.id)) !== STUDIO_CREDITS_MODE) return c.notFound();
      const request = checkoutRequestSchema.safeParse(
        await c.req.json().catch(() => null),
      );
      if (!request.success)
        return c.json({ code: "CREDIT_CHECKOUT_INVALID" }, 400);
      const account = await getCreditAccount(db, user.id, config.mode);
      if (account.blocked)
        return c.json({ code: "CREDIT_ACCOUNT_BLOCKED" }, 409);
      try {
        const result = await makeCreditCheckout({
          db,
          config,
          fetchStripe,
          userId: user.id,
          selection: request.data,
        });
        if (result.kind === "checkout") {
          return c.json({
            checkoutUrl: result.url,
            orderId: request.data.orderId,
          });
        }
        if (result.kind === "paused")
          return c.json({ code: "CREDIT_CHECKOUT_PAUSED" }, 503);
        const code =
          result.kind === "changed"
            ? "CREDIT_PACK_CHANGED"
            : "CREDIT_CHECKOUT_CONFLICT";
        return c.json({ code }, 409);
      } catch {
        return c.json({ code: "CREDIT_CHECKOUT_UNAVAILABLE" }, 502);
      }
    },
  );

  app.post("/api/v1/billing/stripe/webhook", async (c) => {
    const webhook = liveWebhook ?? config;
    if (!webhook) return c.notFound();
    c.header("Cache-Control", "no-store");
    const event = await parseStripeCreditEvent(c.req.raw, webhook);
    if (!event) return c.json({ code: "CREDIT_EVENT_SIGNATURE_INVALID" }, 400);
    try {
      await applyStripeCreditEvent(db, webhook, fetchStripe, event);
    } catch {
      console.warn(
        JSON.stringify({
          event: "studio_credits.reconciliation_failed",
          type: event.type,
          requestId: c.get("requestId"),
        }),
      );
      return c.json({ code: "CREDIT_RECONCILIATION_UNAVAILABLE" }, 503);
    }
    return c.json({ received: true });
  });
};
