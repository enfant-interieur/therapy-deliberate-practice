export const STUDIO_CREDITS_MODE = "studio_credits" as const;
export const CREDIT_RATE_VERSION = "2026-11-30-standard-v2";
export const LEGACY_CREDIT_RATE_VERSION = "2026-11-30-standard-v1";
export const MICROS_PER_CREDIT = 10_000;
export const CREDIT_PACK_MARGIN_PERCENT = 5;
export const CREDIT_MAX_INPUT_TOKENS = 20_000;
export const CREDIT_MAX_OUTPUT_TOKENS = 16_384;
export const CREDIT_MAX_AUDIO_SECONDS = 120;
export const CREDIT_AUDIO_SAMPLE_RATE = 16_000;

const INPUT_NANOS_PER_TOKEN = 2_000;
const CACHED_INPUT_NANOS_PER_TOKEN = 100;
const OUTPUT_NANOS_PER_TOKEN = 10_000;
const TRANSCRIPTION_NANOS_PER_SECOND = 75_000;

export type CreditInputMode = "audio" | "typed";

export type CreditUsage = {
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
};

export const practiceComputeNanos = (
  { inputTokens, cachedInputTokens, outputTokens }: CreditUsage,
  audioSamples: number,
) =>
  (inputTokens - cachedInputTokens) * INPUT_NANOS_PER_TOKEN +
  cachedInputTokens * CACHED_INPUT_NANOS_PER_TOKEN +
  outputTokens * OUTPUT_NANOS_PER_TOKEN +
  Math.ceil(
    (audioSamples * TRANSCRIPTION_NANOS_PER_SECOND) / CREDIT_AUDIO_SAMPLE_RATE,
  );

export const practicePriceMicros = (
  computeNanos: number,
  rateVersion = CREDIT_RATE_VERSION,
) =>
  Math.ceil(
    rateVersion === LEGACY_CREDIT_RATE_VERSION
      ? (computeNanos * 105) / 100_000
      : computeNanos / 1000,
  );

export const practiceCeilingMicros = (mode: CreditInputMode) =>
  practicePriceMicros(
    practiceComputeNanos(
      {
        inputTokens: CREDIT_MAX_INPUT_TOKENS,
        cachedInputTokens: 0,
        outputTokens: CREDIT_MAX_OUTPUT_TOKENS,
      },
      mode === "audio"
        ? CREDIT_MAX_AUDIO_SECONDS * CREDIT_AUDIO_SAMPLE_RATE
        : 0,
    ),
  );

export const STUDIO_CREDIT_PACKS = [
  { id: "essential", priceCents: 500 },
  { id: "practice", priceCents: 1_500 },
  { id: "workshop", priceCents: 3_000 },
] as const;

export type CreditPackId = (typeof STUDIO_CREDIT_PACKS)[number]["id"];

export type CreditPackOffer = {
  id: CreditPackId;
  priceCents: number;
  credits: number;
};

export type CreditCheckoutStatus =
  "pending" | "paid" | "in_review" | "partially_reversed" | "reversed";

export type CreditCheckoutRequest = {
  orderId: string;
  packId: CreditPackId;
  priceCents: number;
  credits: number;
};

export type CreditConsent = {
  rateVersion: string;
  maxMicros: number;
};

export type CreditReceipt = {
  chargedMicros: number;
  computeNanos: number;
  rateVersion: string;
};
