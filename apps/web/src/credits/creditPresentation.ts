import { MICROS_PER_CREDIT } from "@deliberate/shared";

export const formatCredits = (
  micros: number,
  language: string,
  maximum = false,
) => {
  const credits = micros / MICROS_PER_CREDIT;
  return new Intl.NumberFormat(language, {
    maximumFractionDigits: maximum ? 2 : 4,
  }).format(
    maximum ? Math.ceil(micros / (MICROS_PER_CREDIT / 100)) / 100 : credits,
  );
};

export const formatCreditDollars = (cents: number, language: string) =>
  new Intl.NumberFormat(language, {
    style: "currency",
    currency: "USD",
    currencyDisplay: "code",
    maximumFractionDigits: 2,
  }).format(cents / 100);

export const readCreditError = (error: unknown) => {
  if (error && typeof error === "object" && "data" in error) {
    const { data } = error;
    if (
      data &&
      typeof data === "object" &&
      "code" in data &&
      typeof data.code === "string"
    )
      return data.code;
  }
  return null;
};

export const creditSprite = "/credits/porcelain-counter.webp";
export const creditSpriteFallback = "/credits/porcelain-counter.png";

export type StudioCreditRequest = {
  id: string;
  fingerprint: string;
  pending: boolean;
};

export const readCreditRequest = (key: string): StudioCreditRequest | null => {
  try {
    const raw = window.sessionStorage.getItem(key);
    const result = raw ? JSON.parse(raw) : null;
    if (
      result &&
      typeof result.id === "string" &&
      typeof result.fingerprint === "string" &&
      typeof result.pending === "boolean"
    )
      return result;
  } catch {
    // Browsers can deny session storage. The active screen also retains the request.
  }
  return null;
};

export const storeCreditRequest = (
  key: string,
  request: StudioCreditRequest | null,
) => {
  try {
    if (request) window.sessionStorage.setItem(key, JSON.stringify(request));
    else window.sessionStorage.removeItem(key);
  } catch {
    // The same screen can still recover from an interrupted request.
  }
};
