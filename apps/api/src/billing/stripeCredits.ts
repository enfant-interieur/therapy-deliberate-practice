import { sql } from "drizzle-orm";
import { z } from "zod";
import type {
  CreditCheckoutRequest,
  CreditCheckoutStatus,
  CreditPackId,
} from "@deliberate/shared";
import type { ApiDatabase } from "../db/types";
import type {
  CreditLedgerMode,
  StripeCreditWebhookConfig,
  StudioCreditConfig,
} from "./creditConfig";

const STRIPE_API_VERSION = "2026-11-18.endive";
const CHECKOUT_AGE_MS = 60 * 60_000;

type CreditOrder = {
  id: string;
  user_id: string;
  ledger_mode: CreditLedgerMode;
  pack_id: CreditPackId;
  principal_cents: number;
  granted_credits: number | null;
  return_origin: string;
  stripe_session_id: string | null;
  stripe_payment_intent_id: string | null;
  created_at: number;
  paid_at: number | null;
  reversed_cents: number;
  payment_hold: number;
  reconciliation_pending: number;
};

export const getCreditCheckoutStatus = (
  order: CreditOrder,
): CreditCheckoutStatus => {
  if (order.paid_at === null) return "pending";
  if (order.payment_hold || order.reconciliation_pending) return "in_review";
  if (order.reversed_cents === 0) return "paid";
  return order.reversed_cents >= order.principal_cents
    ? "reversed"
    : "partially_reversed";
};

const stripeId = (prefix: string) =>
  z.string().regex(new RegExp(`^${prefix}[a-zA-Z0-9_]+$`));
const sessionIdSchema = stripeId("cs_");
const paymentIntentIdSchema = stripeId("pi_");
const chargeIdSchema = stripeId("ch_");

const getOrder = (db: ApiDatabase, id: string) =>
  db.get<CreditOrder>(sql`SELECT * FROM studio_credit_orders WHERE id = ${id}`);

export const getOwnedCreditOrder = async (
  db: ApiDatabase,
  id: string,
  userId: string,
  mode: CreditLedgerMode,
) => {
  const order = await getOrder(db, id);
  if (order?.user_id === userId && order.ledger_mode === mode) return order;
  return undefined;
};

const callStripe = async <Output>(
  config: StripeCreditWebhookConfig,
  fetchStripe: typeof fetch,
  path: string,
  schema: z.ZodType<Output>,
  options?: { body: URLSearchParams; requestId: string },
) => {
  const response = await fetchStripe(`https://api.stripe.com/v1/${path}`, {
    method: options ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${config.stripeKey}`,
      "Stripe-Version": STRIPE_API_VERSION,
      ...(options
        ? {
            "Content-Type": "application/x-www-form-urlencoded",
            "Idempotency-Key": options.requestId,
          }
        : {}),
    },
    ...(options ? { body: options.body } : {}),
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error("Stripe request did not complete.");
  }
  return schema.parse(await response.json());
};

const checkoutSchema = z.object({
  id: sessionIdSchema,
  livemode: z.boolean(),
  mode: z.literal("payment"),
  currency: z.literal("usd"),
  amount_total: z.number().int().nonnegative(),
  payment_status: z.string(),
  payment_intent: paymentIntentIdSchema.nullable(),
  url: z.url().nullable().optional(),
  metadata: z.object({ studio_credit_order_id: z.uuid() }),
});

export const makeCreditCheckout = async ({
  db,
  config,
  fetchStripe,
  userId,
  selection,
}: {
  db: ApiDatabase;
  config: StudioCreditConfig;
  fetchStripe: typeof fetch;
  userId: string;
  selection: CreditCheckoutRequest;
}) => {
  const now = Date.now();
  const { orderId, packId, priceCents, credits } = selection;
  const pack = config.packs.find((item) => item.id === packId);
  const currentOffer =
    pack?.priceCents === priceCents && pack.credits === credits;
  if (currentOffer) {
    await db.run(sql`
      INSERT INTO studio_credit_orders
        (id, user_id, ledger_mode, pack_id, principal_cents, granted_credits, return_origin, created_at)
      SELECT ${orderId}, ${userId}, ${config.mode}, ${pack.id}, ${pack.priceCents}, ${pack.credits}, ${config.returnOrigin}, ${now}
      WHERE (SELECT COUNT(*) FROM studio_credit_orders
        WHERE user_id = ${userId} AND ledger_mode = ${config.mode} AND created_at > ${now - CHECKOUT_AGE_MS}) < 5
      ON CONFLICT(id) DO NOTHING
    `);
  }
  const order = await getOwnedCreditOrder(db, orderId, userId, config.mode);
  if (config.packs.length === 0 && !order?.stripe_session_id)
    return { kind: "paused" } as const;
  if (!order) return { kind: currentOffer ? "conflict" : "changed" } as const;
  if (
    order.pack_id !== packId ||
    order.paid_at !== null ||
    now - order.created_at >= CHECKOUT_AGE_MS
  )
    return { kind: "conflict" } as const;
  const grantedCredits = order.granted_credits ?? order.principal_cents;
  if (order.principal_cents !== priceCents || grantedCredits !== credits)
    return { kind: "changed" } as const;
  const body = new URLSearchParams({
    mode: "payment",
    "allowed_payment_method_types[0]": "card",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(order.principal_cents),
    "line_items[0][price_data][product_data][name]": `${grantedCredits} Practice Credits | Crédits de pratique`,
    "metadata[studio_credit_order_id]": order.id,
    "payment_intent_data[metadata][studio_credit_order_id]": order.id,
    "adaptive_pricing[enabled]": "false",
    client_reference_id: order.id,
    success_url: `${order.return_origin}/credits?checkout=returned&order=${order.id}`,
    cancel_url: `${order.return_origin}/credits?checkout=cancelled&order=${order.id}`,
  });
  const sessionId = order.stripe_session_id;
  const checkout = await callStripe(
    config,
    fetchStripe,
    sessionId ? `checkout/sessions/${sessionId}` : "checkout/sessions",
    checkoutSchema,
    sessionId ? undefined : { body, requestId: `studio-credits-${order.id}` },
  );
  if (
    (sessionId && checkout.id !== sessionId) ||
    checkout.metadata.studio_credit_order_id !== order.id ||
    checkout.amount_total !== order.principal_cents ||
    checkout.livemode !== (order.ledger_mode === "live") ||
    !checkout.url ||
    new URL(checkout.url).origin !== "https://checkout.stripe.com"
  )
    throw new Error("Stripe returned an unexpected Checkout session.");
  const saved = await db.get<{ id: string }>(sql`
    UPDATE studio_credit_orders SET stripe_session_id = ${checkout.id}
    WHERE id = ${order.id} AND user_id = ${userId} AND ledger_mode = ${config.mode}
      AND (stripe_session_id IS NULL OR stripe_session_id = ${checkout.id})
    RETURNING id
  `);
  if (!saved)
    throw new Error("The Checkout session could not be bound to its order.");
  return { kind: "checkout", url: checkout.url } as const;
};

const stripeEventSchema = z.object({
  livemode: z.boolean(),
  type: z.string(),
  data: z.object({
    object: z.object({
      id: z.string(),
      payment_intent: z.string().nullable().optional(),
      metadata: z
        .object({ studio_credit_order_id: z.string().optional() })
        .nullish(),
      payment_status: z.string().optional(),
    }),
  }),
});
type StripeCreditEvent = z.infer<typeof stripeEventSchema>;

export const parseStripeCreditEvent = async (
  request: Request,
  config: StripeCreditWebhookConfig,
  now = Date.now(),
): Promise<StripeCreditEvent | null> => {
  const header = request.headers.get("Stripe-Signature");
  if (!header || !request.body) return null;
  const pairs = header.split(",");
  const timestamps = pairs.filter((pair) => pair.startsWith("t="));
  const timestamp = timestamps.length === 1 ? timestamps[0].slice(2) : "";
  if (
    !/^\d{10}$/.test(timestamp) ||
    Math.abs(now / 1000 - Number(timestamp)) > 300
  )
    return null;
  const signatures = pairs
    .filter((pair) => /^v1=[a-f0-9]{64}$/i.test(pair))
    .slice(0, 8)
    .map((pair) =>
      Uint8Array.from(pair.slice(3).match(/../g)!, (hex) =>
        Number.parseInt(hex, 16),
      ),
    );
  if (!signatures.length) return null;

  const chunks: Uint8Array[] = [];
  const reader = request.body.getReader();
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 256_000) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const encoder = new TextEncoder();
  const prefix = encoder.encode(`${timestamp}.`);
  const bytes = new Uint8Array(prefix.length + length);
  bytes.set(prefix);
  let offset = prefix.length;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(config.stripeWebhookSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const verified = await Promise.all(
    signatures.map((signature) =>
      crypto.subtle.verify("HMAC", key, signature, bytes),
    ),
  );
  if (!verified.some(Boolean)) return null;

  try {
    const event = stripeEventSchema.safeParse(
      JSON.parse(new TextDecoder().decode(bytes.subarray(prefix.length))),
    );
    return event.success && event.data.livemode === (config.mode === "live")
      ? event.data
      : null;
  } catch {
    return null;
  }
};

const paymentIntentSchema = z.object({
  id: paymentIntentIdSchema,
  amount: z.number().int().positive(),
  amount_received: z.number().int().nonnegative(),
  currency: z.string(),
  livemode: z.boolean(),
  status: z.string(),
  latest_charge: chargeIdSchema.nullable(),
  metadata: z.object({ studio_credit_order_id: z.uuid().optional() }),
});
const reversalListSchema = z.object({
  has_more: z.literal(false),
  data: z.array(
    z.object({
      id: z.string(),
      status: z.string(),
      amount: z.number().int().nonnegative(),
      currency: z.string(),
      charge: chargeIdSchema,
    }),
  ),
});

const paidEvents = new Set([
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
]);
const reversalEvents = new Set([
  "charge.refunded",
  "refund.created",
  "refund.updated",
  "refund.failed",
  "charge.dispute.created",
  "charge.dispute.updated",
  "charge.dispute.closed",
  "charge.dispute.funds_withdrawn",
  "charge.dispute.funds_reinstated",
]);
const terminalDisputes = new Set([
  "won",
  "lost",
  "warning_closed",
  "prevented",
]);
const terminalRefunds = new Set(["succeeded", "failed", "canceled"]);

export const applyStripeCreditEvent = async (
  db: ApiDatabase,
  config: StripeCreditWebhookConfig,
  fetchStripe: typeof fetch,
  event: StripeCreditEvent,
) => {
  const isPayment = paidEvents.has(event.type);
  if (!isPayment && !reversalEvents.has(event.type)) return;
  const data = event.data.object;
  if (isPayment && data.payment_status !== "paid") return;
  const intentId = paymentIntentIdSchema.safeParse(data.payment_intent);
  if (!intentId.success) return;
  const paymentPath = `payment_intents/${intentId.data}`;
  const lookupId = isPayment
    ? z.uuid().safeParse(data.metadata?.studio_credit_order_id).data
    : (await callStripe(config, fetchStripe, paymentPath, paymentIntentSchema))
        .metadata.studio_credit_order_id;
  if (!lookupId) return;
  const order = await getOrder(db, lookupId);
  if (!order || order.ledger_mode !== config.mode) return;
  if (!order.stripe_session_id)
    throw new Error("The credit order is awaiting its Checkout binding.");
  if (isPayment && data.id !== order.stripe_session_id)
    throw new Error(
      "The credit event belongs to a different Checkout session.",
    );
  if (
    order.stripe_payment_intent_id &&
    order.stripe_payment_intent_id !== intentId.data
  )
    throw new Error("The credit order is bound to a different payment.");

  const generation = await db.get<{ reconciliation_generation: number }>(sql`
    UPDATE studio_credit_orders
    SET reconciliation_generation = reconciliation_generation + 1, reconciliation_pending = 1
    WHERE id = ${order.id} AND ledger_mode = ${config.mode}
    RETURNING reconciliation_generation
  `);
  if (!generation)
    throw new Error("The credit reconciliation could not start.");
  const [checkout, payment] = await Promise.all([
    callStripe(
      config,
      fetchStripe,
      `checkout/sessions/${order.stripe_session_id}`,
      checkoutSchema,
    ),
    callStripe(config, fetchStripe, paymentPath, paymentIntentSchema),
  ]);
  const isLive = config.mode === "live";
  if (
    checkout.id !== order.stripe_session_id ||
    checkout.payment_intent !== intentId.data ||
    checkout.metadata.studio_credit_order_id !== order.id ||
    checkout.amount_total !== order.principal_cents ||
    checkout.livemode !== isLive ||
    checkout.payment_status !== "paid" ||
    payment.id !== intentId.data ||
    payment.metadata.studio_credit_order_id !== order.id ||
    payment.currency !== "usd" ||
    payment.livemode !== isLive ||
    payment.status !== "succeeded" ||
    payment.amount !== order.principal_cents ||
    payment.amount_received !== order.principal_cents ||
    !payment.latest_charge
  )
    throw new Error("Stripe did not confirm the exact credit order principal.");

  const charge = payment.latest_charge;
  const [refunds, disputes] = await Promise.all([
    callStripe(
      config,
      fetchStripe,
      `refunds?charge=${charge}&limit=100`,
      reversalListSchema,
    ),
    callStripe(
      config,
      fetchStripe,
      `disputes?charge=${charge}&limit=100`,
      reversalListSchema,
    ),
  ]);
  const distinct = (rows: typeof refunds.data) => [
    ...new Map(rows.map((row) => [row.id, row])).values(),
  ];
  const refundRows = distinct(refunds.data);
  const disputeRows = distinct(disputes.data);
  if (
    [...refundRows, ...disputeRows].some(
      (row) => row.charge !== charge || row.currency !== "usd",
    )
  ) {
    throw new Error("Stripe returned mismatched reversal records.");
  }
  const refunded = refundRows.reduce(
    (sum, row) => sum + (row.status === "succeeded" ? row.amount : 0),
    0,
  );
  const lost = disputeRows.reduce(
    (sum, row) => sum + (row.status === "lost" ? row.amount : 0),
    0,
  );
  const reversed = Math.min(order.principal_cents, refunded + lost);
  const locked =
    refundRows.some((row) => !terminalRefunds.has(row.status)) ||
    disputeRows.some((row) => !terminalDisputes.has(row.status));
  await db.run(sql`
    UPDATE studio_credit_orders SET stripe_payment_intent_id = ${payment.id},
      reversed_cents = ${reversed}, payment_hold = ${locked ? 1 : 0}, reconciliation_pending = 0
    WHERE id = ${order.id} AND ledger_mode = ${config.mode}
      AND reconciliation_generation = ${generation.reconciliation_generation}
      AND (stripe_payment_intent_id IS NULL OR stripe_payment_intent_id = ${payment.id})
  `);
  if (isPayment) {
    // Confirmation is monotonic even if a concurrent reversal owns the latest generation.
    await db.run(sql`
      UPDATE studio_credit_orders SET
        paid_at = COALESCE(paid_at, ${Date.now()}), stripe_payment_intent_id = ${payment.id}
      WHERE id = ${order.id} AND ledger_mode = ${config.mode}
        AND stripe_session_id = ${checkout.id}
        AND (stripe_payment_intent_id IS NULL OR stripe_payment_intent_id = ${payment.id})
    `);
  }
};
