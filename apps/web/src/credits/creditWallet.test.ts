import { describe, it, expect } from "vitest";
import {
  CREDIT_MAX_AUDIO_SECONDS,
  CREDIT_RATE_VERSION,
  practiceCeilingMicros,
  studioCreditWalletSchema,
} from "@deliberate/shared";

const offer = { id: "essential", priceCents: 500, credits: 400 };
const wallet = {
  balanceMicros: 700_000,
  availableMicros: 550_000,
  blocked: false,
  testMode: true,
  rateVersion: CREDIT_RATE_VERSION,
  maxAudioSeconds: CREDIT_MAX_AUDIO_SECONDS,
  ceilingMicros: {
    typed: practiceCeilingMicros("typed"),
    audio: practiceCeilingMicros("audio"),
  },
  packs: [offer],
  activity: [],
  order: null,
};
const valid = (change: Record<string, unknown>) =>
  studioCreditWalletSchema.safeParse({ ...wallet, ...change }).success;

describe("the credit summary used for consent and checkout", () => {
  it("accepts reservations, paused sales and blocked reversals", () => {
    expect(valid({})).toBe(true);
    expect(valid({ packs: [] })).toBe(true);
    expect(
      valid({ blocked: true, balanceMicros: -100, availableMicros: 0 }),
    ).toBe(true);
  });
  it("rejects an unusable quote instead of treating it as free", () => {
    for (const ceilingMicros of [
      undefined,
      {},
      { typed: 0, audio: 50 },
      { typed: 1.5, audio: 2 },
      { typed: 1, audio: NaN },
      { typed: 1, audio: Number.MAX_SAFE_INTEGER + 1 },
    ])
      expect(valid({ ceilingMicros })).toBe(false);
    expect(valid({ rateVersion: " " })).toBe(false);
    expect(valid({ maxAudioSeconds: 0 })).toBe(false);
  });
  it("rejects impossible balances and ambiguous offers", () => {
    expect(valid({ availableMicros: wallet.balanceMicros + 1 })).toBe(false);
    expect(valid({ balanceMicros: -1, availableMicros: 0 })).toBe(false);
    expect(valid({ packs: [offer, { ...offer, credits: 30 }] })).toBe(false);
    expect(valid({ packs: [{ ...offer, priceCents: 0 }] })).toBe(false);
    expect(valid({ packs: [{ ...offer, credits: 0 }] })).toBe(false);
  });
});
