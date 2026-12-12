import { useEffect, useId, useRef, useState } from "react";
import { practiceTaskId } from "../utils/exerciseDestination";
import { Link, Navigate, useLocation, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  STUDIO_CREDITS_MODE,
  MICROS_PER_CREDIT,
  type CreditCheckoutRequest,
  type CreditPackId,
} from "@deliberate/shared";
import {
  api,
  useCreateStudioCreditCheckoutMutation,
  useGetMeSettingsQuery,
  useGetStudioCreditsQuery,
} from "../store/api";
import { useAppDispatch } from "../store/hooks";
import { CreditTokenStack } from "../credits/CreditTokenStack";
import {
  formatCreditDollars,
  formatCredits,
  readCreditError,
} from "../credits/creditPresentation";
import "../credits/PracticeCredits.css";

export const PracticeCreditsPage = () => {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const dispatch = useAppDispatch();
  const [params] = useSearchParams();
  const { state } = useLocation();
  const selected =
    typeof state?.practicePath === "string"
      ? practiceTaskId(state.practicePath)
      : undefined;
  const checkout = params.get("checkout");
  const order = params.get("order") ?? undefined;
  const { currentData: settings, isLoading: loadingSettings } =
    useGetMeSettingsQuery();
  const selectedMode =
    settings?.aiMode === STUDIO_CREDITS_MODE &&
    Boolean(settings.studioCreditsAvailable);
  const {
    currentData: wallet,
    isError,
    refetch,
  } = useGetStudioCreditsQuery(order ? { order } : undefined, {
    skip: !selectedMode,
  });
  const [checkoutMutation] = useCreateStudioCreditCheckoutMutation();
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [checkoutLink, setCheckoutLink] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<CreditPackId>("essential");
  const [checkoutIssue, setCheckoutIssue] = useState<string | null>(null);
  const pending = useRef<CreditCheckoutRequest | null>(null);
  const busy = useRef(false);
  const radioName = useId();
  const fromCheckout = checkout === "returned" || checkout === "cancelled";
  const orderStatus = fromCheckout ? wallet?.order?.status : undefined;
  const waiting = checkout === "returned" && orderStatus === "pending";
  const inReview = orderStatus === "in_review";
  const needsStatusCheck = waiting || inReview;
  const confirmed = orderStatus === "paid";
  const reversed = orderStatus === "reversed";
  const adjusted = orderStatus === "partially_reversed";
  const orderSettled = confirmed || reversed || adjusted;
  useEffect(() => {
    if (orderSettled) dispatch(api.util.invalidateTags(["StudioCredits"]));
  }, [orderSettled, dispatch]);
  useEffect(() => {
    if (!needsStatusCheck) return;
    const polling = window.setInterval(() => void refetch(), 2000);
    const stop = window.setTimeout(() => window.clearInterval(polling), 30_000);
    return () => {
      window.clearInterval(polling);
      window.clearTimeout(stop);
    };
  }, [needsStatusCheck, refetch]);

  useEffect(() => {
    const unlockOnRestore = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      busy.current = false;
      setCheckoutLoading(false);
      setCheckoutLink(null);
    };
    window.addEventListener("pageshow", unlockOnRestore);
    return () => window.removeEventListener("pageshow", unlockOnRestore);
  }, []);

  if (!settings && loadingSettings)
    return <p role="status">{t("credits.loading")}</p>;
  if (!selectedMode) return <Navigate replace to="/settings" />;
  if (!wallet) {
    return (
      <main className="credit-page">
        <h1>{t("credits.title")}</h1>
        <p role="status">
          {t(isError ? "credits.loadError" : "credits.loading")}
        </p>
        {isError && (
          <button type="button" onClick={() => void refetch()}>
            {t("credits.refresh")}
          </button>
        )}
      </main>
    );
  }
  const selectedPack = wallet.packs.find((pack) => pack.id === selectedId);

  const canPractise =
    !wallet.blocked &&
    wallet.availableMicros >=
      Math.min(wallet.ceilingMicros.typed, wallet.ceilingMicros.audio);
  const checkoutDisabled =
    checkoutLoading ||
    Boolean(checkoutLink) ||
    wallet.blocked ||
    needsStatusCheck;

  const beginCheckout = async () => {
    if (!selectedPack || busy.current) return;
    setCheckoutIssue(null);
    busy.current = true;
    setCheckoutLoading(true);
    const request =
      pending.current?.packId === selectedPack.id &&
      pending.current.priceCents === selectedPack.priceCents &&
      pending.current.credits === selectedPack.credits
        ? pending.current
        : {
            orderId: crypto.randomUUID(),
            packId: selectedPack.id,
            priceCents: selectedPack.priceCents,
            credits: selectedPack.credits,
          };
    pending.current = request;
    let checkoutOpened = false;
    try {
      const result = await checkoutMutation(request).unwrap();
      const url = new URL(result.checkoutUrl);
      if (url.origin !== "https://checkout.stripe.com")
        throw new Error(t("credits.checkoutError"));
      checkoutOpened = true;
      setCheckoutLink(url.href);
      window.location.assign(url.href);
    } catch (error) {
      const code = readCreditError(error);
      if (code === "CREDIT_PACK_CHANGED" || code === "CREDIT_CHECKOUT_PAUSED") {
        pending.current = null;
        setCheckoutIssue(
          code === "CREDIT_PACK_CHANGED"
            ? "credits.packChanged"
            : "credits.salesPaused",
        );
        await refetch();
      } else {
        if (code === "CREDIT_CHECKOUT_CONFLICT") pending.current = null;
        setCheckoutIssue(
          code === "CREDIT_ACCOUNT_BLOCKED"
            ? "credits.blocked"
            : "credits.checkoutError",
        );
      }
    } finally {
      if (!checkoutOpened) busy.current = false;
      setCheckoutLoading(false);
    }
  };

  return (
    <div className="credit-page">
      {selected && (
        <Link className="credit-return mr-5" to={"/practice/" + selected}>
          {t("firstPractice.returnPractice")}
        </Link>
      )}
      <Link className="credit-return" to="/">
        {t("credits.back")}
      </Link>
      <header className="credit-hero">
        <div className="credit-hero-copy">
          <h1>{t("credits.title")}</h1>
          <p>{t("credits.description")}</p>
          <p className="credit-balance" aria-live="polite">
            <strong>{formatCredits(wallet.balanceMicros, language)}</strong>
            <span>{t("credits.balanceLabel")}</span>
          </p>
        </div>
        <div className="credit-hero-art">
          <CreditTokenStack
            count={4}
            className={confirmed && canPractise ? "credit-counter-arrival" : ""}
          />
        </div>
      </header>

      {wallet.testMode && (
        <p className="credit-test" role="status">
          {t("credits.testMode")}
        </p>
      )}
      {checkout === "cancelled" &&
        (!orderStatus || orderStatus === "pending") &&
        !wallet.blocked && (
          <p className="credit-note" role="status">
            {t("credits.cancelled")}
          </p>
        )}
      {needsStatusCheck && (
        <p className="credit-note" role="status">
          {t(inReview ? "credits.paymentInReview" : "credits.pending")}{" "}
          <button type="button" onClick={() => void refetch()}>
            {t("credits.refresh")}
          </button>
        </p>
      )}
      {confirmed && (
        <div className="credit-note credit-note-success">
          <p role="status">{t("credits.confirmed")}</p>
          {canPractise && (
            <Link className="credit-next-step" to="/">
              {t("credits.findExercise")}
            </Link>
          )}
        </div>
      )}
      {(reversed || adjusted) && (
        <p className="credit-note" role="status">
          {t(reversed ? "credits.paymentReversed" : "credits.paymentAdjusted")}
        </p>
      )}
      {checkout === "returned" && !orderStatus && (
        <p className="credit-note" role="status">
          {t("credits.orderUnavailable")}
        </p>
      )}
      {wallet.blocked && !inReview && (
        <p className="credit-note" role="alert">
          {t("credits.blocked")}
        </p>
      )}

      <section
        className="credit-purchase"
        aria-labelledby="credit-purchase-title"
      >
        <h2 id="credit-purchase-title">
          {t(
            wallet.packs.length ? "credits.choosePack" : "credits.salesPaused",
          )}
        </h2>
        {wallet.packs.length === 0 ? (
          <p className="credit-note">{t("credits.pausedBalance")}</p>
        ) : (
          <fieldset disabled={checkoutDisabled} className="credit-pack-grid">
            <legend className="sr-only">{t("credits.choosePack")}</legend>
            {wallet.packs.map((pack, index) => {
              const rounds = Math.floor(
                (pack.credits * MICROS_PER_CREDIT) / wallet.ceilingMicros.audio,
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
        )}
        {checkoutIssue &&
          (wallet.packs.length > 0 ||
            checkoutIssue !== "credits.salesPaused") && (
            <p className="credit-note" role="alert">
              {t(checkoutIssue)}
            </p>
          )}
        {selectedPack && (
          <div className="credit-checkout">
            {checkoutLink ? (
              <a className="credit-pay" href={checkoutLink}>
                {t("credits.continueStripe", {
                  price: formatCreditDollars(selectedPack.priceCents, language),
                })}
              </a>
            ) : (
              <button
                className="credit-pay"
                type="button"
                disabled={checkoutDisabled}
                onClick={() => void beginCheckout()}
              >
                {t(
                  checkoutLoading
                    ? "credits.openingCheckout"
                    : "credits.checkout",
                  {
                    price: formatCreditDollars(
                      selectedPack.priceCents,
                      language,
                    ),
                  },
                )}
              </button>
            )}
            <p>{t("credits.checkoutDetail")}</p>
          </div>
        )}
        <details className="credit-pricing">
          <summary>{t("credits.pricingTitle")}</summary>
          <p>
            {t("credits.pricingDetail", {
              audio: formatCredits(wallet.ceilingMicros.audio, language, true),
              typed: formatCredits(wallet.ceilingMicros.typed, language, true),
              minutes: wallet.maxAudioSeconds / 60,
            })}
          </p>
          <p>{t("credits.scope")}</p>
        </details>
      </section>

      {wallet.activity.length > 0 && (
        <section
          className="credit-activity"
          aria-labelledby="credit-activity-title"
        >
          <h2 id="credit-activity-title">{t("credits.activity")}</h2>
          <ul>
            {wallet.activity.map((item) => (
              <li key={item.id}>
                <span>
                  <strong>
                    {t(
                      item.kind === "purchase"
                        ? "credits.purchase"
                        : "credits.assessment",
                    )}
                  </strong>
                  <time dateTime={new Date(item.at).toISOString()}>
                    {new Intl.DateTimeFormat(language, {
                      dateStyle: "medium",
                    }).format(item.at)}
                  </time>
                  {item.reversalMicros > 0 && (
                    <small>
                      {t("credits.reversal", {
                        amount: formatCredits(item.reversalMicros, language),
                      })}
                    </small>
                  )}
                </span>
                <strong>
                  {item.kind === "purchase" ? "+" : "−"}
                  {formatCredits(item.amountMicros, language)}
                </strong>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};
