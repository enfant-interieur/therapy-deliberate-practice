import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  MICROS_PER_CREDIT,
  practiceCeilingMicros,
  type CreditPackId,
  type CreditPackOffer,
} from "@deliberate/shared";
import {
  useActivateStudioCreditsMutation,
  useGetCreditPacksQuery,
} from "../store/api";
import { CreditTokenStack } from "./CreditTokenStack";
import {
  formatCreditDollars,
  formatCredits,
  readCreditError,
} from "./creditPresentation";
import type { creditReturn } from "./creditReturn";

export function CreditPacks({
  packs,
  audioCeiling,
  selectedId,
  setSelectedId,
  disabled,
}: {
  packs: CreditPackOffer[];
  audioCeiling: number;
  selectedId: CreditPackId;
  setSelectedId: (id: CreditPackId) => void;
  disabled: boolean;
}) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const radioName = useId();
  return (
    <fieldset disabled={disabled} className="credit-pack-grid">
      <legend className="sr-only">{t("credits.choosePack")}</legend>
      {packs.map((pack, index) => {
        const rounds = Math.floor(
          (pack.credits * MICROS_PER_CREDIT) / audioCeiling,
        );
        return (
          <label className="credit-pack" key={pack.id}>
            <input
              type="radio"
              name={radioName}
              value={pack.id}
              checked={selectedId === pack.id}
              onChange={() => setSelectedId(pack.id)}
            />
            <span className="credit-pack-visual">
              <CreditTokenStack count={index + 1} />
            </span>
            <span className="credit-pack-name">
              {t(`credits.packs.${pack.id}`)}
            </span>
            <strong>
              {t("credits.count", {
                amount: formatCredits(
                  pack.credits * MICROS_PER_CREDIT,
                  language,
                ),
              })}
            </strong>
            <span className="credit-pack-price">
              {formatCreditDollars(pack.priceCents, language)}
            </span>
            <span className="credit-pack-rounds">
              {t("credits.rounds", { count: rounds })}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

type StoreProps = {
  initial: CreditPackId;
  owner?: string;
  available?: boolean;
  settingsFailed?: boolean;
  retrySettings?: () => void;
  onSelect?: (id: CreditPackId) => void;
  destination?: ReturnType<typeof creditReturn>;
};

export function CreditStorefront({
  initial,
  owner,
  available,
  settingsFailed,
  retrySettings,
  onSelect,
  destination,
}: StoreProps) {
  const { t } = useTranslation();
  const { currentData, isFetching, isError, refetch } = useGetCreditPacksQuery(
    undefined,
    { refetchOnFocus: true, refetchOnReconnect: true },
  );
  const [activate, { isLoading, error, isSuccess }] =
    useActivateStudioCreditsMutation();
  const [selectedId, setSelectedId] = useState(initial);
  const changed = readCreditError(error) === "CREDIT_ACCOUNT_CHANGED";
  const busy = isFetching || isLoading || isSuccess;
  const failed = settingsFailed || isError;
  const packs = failed || !currentData ? [] : currentData;
  const paused = packs.length === 0 || (owner && !available);
  const target = "/credits?pack=" + selectedId;
  const showOffers = !paused && !changed;
  return (
    <div className="credit-page credit-store">
      {destination ? (
        <Link
          className="credit-return"
          to={destination.practicePath}
          state={destination}
        >
          {t("firstPractice.returnPractice")}
        </Link>
      ) : (
        <Link className="credit-return" to="/">
          {t("credits.back")}
        </Link>
      )}
      <header className="credit-hero">
        <div className="credit-hero-copy">
          <h1>{t(showOffers ? "credits.buy" : "credits.title")}</h1>
          {showOffers && <p>{t("credits.storeIntro")}</p>}
        </div>
        {showOffers && (
          <div className="credit-hero-art">
            <CreditTokenStack count={4} />
          </div>
        )}
      </header>
      <section
        className="credit-purchase"
        aria-labelledby={showOffers ? "credit-purchase-title" : undefined}
      >
        {showOffers && (
          <h2 id="credit-purchase-title">{t("credits.choosePack")}</h2>
        )}
        {failed || changed ? (
          <div className="credit-note" role="alert">
            <p>
              {t(changed ? "credits.accountChanged" : "credits.offerFailed")}
            </p>
            <button
              type="button"
              className="credit-refresh"
              onClick={() => {
                if (changed) return window.location.reload();
                retrySettings?.();
                void refetch();
              }}
            >
              {t(changed ? "credits.reload" : "credits.refresh")}
            </button>
          </div>
        ) : !currentData ? (
          <p role="status">{t("credits.loadingPacks")}</p>
        ) : paused ? (
          <div className="credit-note">
            <p role="status">{t("credits.salesPaused")}</p>
            <button
              className="credit-refresh"
              type="button"
              disabled={isFetching}
              onClick={() => {
                retrySettings?.();
                void refetch();
              }}
            >
              {t("credits.refresh")}
            </button>
          </div>
        ) : (
          <>
            <CreditPacks
              packs={packs}
              audioCeiling={practiceCeilingMicros("audio")}
              selectedId={selectedId}
              setSelectedId={(id) => {
                setSelectedId(id);
                onSelect?.(id);
              }}
              disabled={busy}
            />
            <div className="credit-checkout">
              {owner ? (
                <button
                  className="credit-pay"
                  type="button"
                  disabled={busy}
                  onClick={() => void activate(owner)}
                >
                  {t(
                    isSuccess || isLoading
                      ? "credits.activating"
                      : "credits.activate",
                  )}
                </button>
              ) : (
                <Link
                  className="credit-pay"
                  to={"/login?returnTo=" + encodeURIComponent(target)}
                >
                  {t("credits.signInBuy")}
                </Link>
              )}
              {error && <p role="alert">{t("credits.activationFailed")}</p>}
              {owner && <p>{t("credits.activateDetail")}</p>}
              <p>{t("credits.checkoutDetail")}</p>
            </div>
          </>
        )}
      </section>
      {showOffers && (
        <details className="credit-pricing">
          <summary>{t("credits.pricingTitle")}</summary>
          <p>{t("credits.description")}</p>
          <p>{t("credits.scope")}</p>
          <p>{t("credits.differentFromXP")}</p>
        </details>
      )}
    </div>
  );
}
