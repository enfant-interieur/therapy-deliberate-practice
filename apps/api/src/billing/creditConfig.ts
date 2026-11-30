export type CreditLedgerMode = "test" | "live";

export type StudioCreditConfig = {
  mode: CreditLedgerMode;
  openAiKey: string;
  stripeKey: string;
  stripeWebhookSecret: string;
  returnOrigin: string;
};

export const resolveCreditConfig = (input: {
  mode?: string;
  openAiKey?: string;
  stripeKey?: string;
  stripeWebhookSecret?: string;
  authBaseUrl?: string;
  environment?: string;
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
    };
  } catch {
    return undefined;
  }
};
