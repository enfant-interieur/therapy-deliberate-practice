import type { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import {
  CREDIT_MAX_AUDIO_SECONDS,
  CREDIT_RATE_VERSION,
  STUDIO_CREDIT_PACKS,
  STUDIO_CREDITS_MODE,
  practiceCeilingMicros,
} from "@deliberate/shared";
import type { ApiHonoEnv } from "../httpTypes";
import type { ApiDatabase } from "../db/types";
import type { StudioCreditConfig } from "./creditConfig";
import { getCreditAccount, getCreditActivity } from "./creditLedger";
import {
  applyStripeCreditEvent,
  getOwnedCreditOrder,
  makeCreditCheckout,
  parseStripeCreditEvent,
} from "./stripeCredits";

const checkoutRequestSchema = z
  .object({
    packId: z.enum(STUDIO_CREDIT_PACKS.map((pack) => pack.id)),
    orderId: z.uuid(),
  })
  .strict();

export const registerStudioCreditRoutes = (
  app: Hono<ApiHonoEnv>,
  db: ApiDatabase,
  config: StudioCreditConfig | undefined,
  getMode: (userId: string) => Promise<string | undefined>,
  fetchStripe: typeof fetch = fetch,
) => {
  app.get("/api/v1/me/credits", async (c) => {
    const user = c.get("user");
    if (!config || (await getMode(user.id)) !== STUDIO_CREDITS_MODE)
      return c.notFound();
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
        ? { id: order.id, status: order.paid_at === null ? "pending" : "paid" }
        : null,
      testMode: config.mode === "test",
      rateVersion: CREDIT_RATE_VERSION,
      maxAudioSeconds: CREDIT_MAX_AUDIO_SECONDS,
      ceilingMicros: {
        typed: practiceCeilingMicros("typed"),
        audio: practiceCeilingMicros("audio"),
      },
      packs: STUDIO_CREDIT_PACKS,
    });
  });

  app.post(
    "/api/v1/me/credits/checkout",
    bodyLimit({
      maxSize: 2048,
      onError: (c) => c.json({ code: "CREDIT_CHECKOUT_INVALID" }, 413),
    }),
    async (c) => {
      const user = c.get("user");
      if (!config || (await getMode(user.id)) !== STUDIO_CREDITS_MODE)
        return c.notFound();
      const request = checkoutRequestSchema.safeParse(
        await c.req.json().catch(() => null),
      );
      if (!request.success)
        return c.json({ code: "CREDIT_CHECKOUT_INVALID" }, 400);
      const { orderId, packId } = request.data;
      const pack = STUDIO_CREDIT_PACKS.find((item) => item.id === packId)!;
      const account = await getCreditAccount(db, user.id, config.mode);
      if (account.blocked)
        return c.json({ code: "CREDIT_ACCOUNT_BLOCKED" }, 409);
      try {
        const checkoutUrl = await makeCreditCheckout({
          db,
          config,
          fetchStripe,
          orderId,
          userId: user.id,
          pack,
        });
        return checkoutUrl
          ? c.json({ checkoutUrl, orderId })
          : c.json({ code: "CREDIT_CHECKOUT_CONFLICT" }, 409);
      } catch {
        return c.json({ code: "CREDIT_CHECKOUT_UNAVAILABLE" }, 502);
      }
    },
  );

  app.post("/api/v1/billing/stripe/webhook", async (c) => {
    if (!config) return c.notFound();
    c.header("Cache-Control", "no-store");
    const event = await parseStripeCreditEvent(c.req.raw, config);
    if (!event) return c.json({ code: "CREDIT_EVENT_SIGNATURE_INVALID" }, 400);
    try {
      await applyStripeCreditEvent(db, config, fetchStripe, event);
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
