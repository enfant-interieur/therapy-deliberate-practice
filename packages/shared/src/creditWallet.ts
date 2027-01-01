import { z } from "zod";
import {
  STUDIO_CREDIT_PACKS,
  type CreditCheckoutRequest,
  type CreditCheckoutStatus,
  type CreditPackOffer,
} from "./studioCredits";

const packId = z.enum(STUDIO_CREDIT_PACKS.map((pack) => pack.id));
const packTerms = {
  priceCents: z.number().int().min(1).max(3000),
  credits: z.number().int().min(1).max(3000),
};
const packSchema = z.object({
  id: packId,
  ...packTerms,
}) satisfies z.ZodType<CreditPackOffer>;
export const publicCreditPacksSchema = z.array(packSchema).refine(
  (packs) =>
    packs.length === 0 ||
    (packs.length === STUDIO_CREDIT_PACKS.length &&
      packs.every((pack, i) => {
        const offer = STUDIO_CREDIT_PACKS[i];
        return (
          pack.id === offer.id &&
          pack.priceCents === offer.priceCents &&
          pack.credits <= pack.priceCents
        );
      })),
);
export const checkoutRequestSchema = z
  .object({
    packId,
    orderId: z.uuid(),
    ...packTerms,
  })
  .strict() satisfies z.ZodType<CreditCheckoutRequest>;

const orderStatus = z.enum([
  "pending",
  "paid",
  "in_review",
  "partially_reversed",
  "reversed",
]) satisfies z.ZodType<CreditCheckoutStatus>;
const quantity = z.number().int().nonnegative();
const positive = z.number().int().positive();

// A wallet can be overdrawn after a reversal. Such accounts must be blocked.
// Only spendable funds count toward the maximum that a learner can approve.
export const studioCreditWalletSchema = z
  .object({
    balanceMicros: z.number().int(),
    availableMicros: quantity,
    blocked: z.boolean(),
    testMode: z.boolean(),
    rateVersion: z.string().trim().min(1),
    maxAudioSeconds: positive,
    ceilingMicros: z
      .object({ typed: positive, audio: positive })
      .refine(({ typed, audio }) => audio >= typed),
    packs: z
      .array(packSchema)
      .refine(
        (packs) => new Set(packs.map(({ id }) => id)).size === packs.length,
      ),
    activity: z.array(
      z.object({
        id: z.string().min(1),
        kind: z.enum(["purchase", "assessment"]),
        at: quantity.max(8640000000000000),
        amountMicros: quantity,
        reversalMicros: quantity,
        computeNanos: quantity.nullable(),
      }),
    ),
    order: z.object({ id: z.uuid(), status: orderStatus }).nullable(),
  })
  .refine(
    ({ balanceMicros, availableMicros, blocked }) =>
      (blocked || balanceMicros >= 0) &&
      availableMicros <= Math.max(0, balanceMicros),
  );
export type StudioCreditWallet = z.infer<typeof studioCreditWalletSchema>;
