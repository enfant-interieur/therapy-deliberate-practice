import {
  CREDIT_PACK_MARGIN_PERCENT,
  MICROS_PER_CREDIT,
  STUDIO_CREDIT_PACKS,
  practiceCeilingMicros,
  type CreditPackOffer,
} from "@deliberate/shared";

export type CreditLedgerMode = "test" | "live";

export type StudioCreditConfig = {
  mode: CreditLedgerMode;
  openAiKey: string;
  stripeKey: string;
  stripeWebhookSecret: string;
  returnOrigin: string;
  packs: CreditPackOffer[];
};

const readUnsignedInteger = (value?: string) =>
  value !== undefined && /^\d+$/.test(value) ? Number(value) : NaN;

const resolveCreditPacks = (
  variableCostBps?: string,
  fixedCostCents?: string,
): CreditPackOffer[] => {
  const bps = readUnsignedInteger(variableCostBps);
  const fixed = readUnsignedInteger(fixedCostCents);
  if (
    !Number.isSafeInteger(bps) ||
    bps > 10_000 ||
    !Number.isSafeInteger(fixed) ||
    fixed > 3_000
  )
    return [];

  const packs = STUDIO_CREDIT_PACKS.map((pack) => ({
    ...pack,
    credits:
      pack.priceCents -
      fixed -
      Math.ceil((pack.priceCents * bps) / 10_000) -
      Math.ceil((pack.priceCents * CREDIT_PACK_MARGIN_PERCENT) / 100),
  }));
  const minimumMicros = practiceCeilingMicros("audio");
  return packs.every(
    (pack) => pack.credits * MICROS_PER_CREDIT >= minimumMicros,
  )
    ? packs
    : [];
};

export const resolveCreditConfig = (input: {
  mode?: string;
  openAiKey?: string;
  stripeKey?: string;
  stripeWebhookSecret?: string;
  authBaseUrl?: string;
  environment?: string;
  variableCostBps?: string;
  fixedCostCents?: string;
}): StudioCreditConfig | undefined => {
  const { mode, stripeKey, stripeWebhookSecret, openAiKey = "" } = input;
  if (mode !== "test" && mode !== "live") return undefined;
  if (!stripeKey || !new RegExp(`^(sk|rk)_${mode}_`).test(stripeKey))
    return undefined;
  if (!stripeWebhookSecret?.startsWith("whsec_")) return undefined;
  if (mode === "live" && !openAiKey) return undefined;
  if (mode === "test" && input.environment === "production") return undefined;
  try {
    const origin = new URL(input.authBaseUrl ?? "");
    const https = origin.protocol === "https:";
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(
      origin.hostname,
    );
    if (
      origin.username ||
      origin.password ||
      (!https && !(mode === "test" && loopback && origin.protocol === "http:"))
    )
      return undefined;
    return {
      mode,
      openAiKey: mode === "live" ? openAiKey : "",
      stripeKey,
      stripeWebhookSecret,
      returnOrigin: origin.origin,
      packs: resolveCreditPacks(input.variableCostBps, input.fixedCostCents),
    };
  } catch {
    return undefined;
  }
};
