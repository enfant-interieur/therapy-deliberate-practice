import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import {
  creditReturn,
  rememberCreditReturn,
  restoreCreditReturn,
} from "../credits/creditReturn";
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
} from "../store/api";
import { useAppDispatch, useAppSelector } from "../store/hooks";
import { useCreditWallet } from "../credits/useCreditWallet";
import { CreditTokenStack } from "../credits/CreditTokenStack";
import {
  formatCreditDollars,
  formatCredits,
  readCreditError,
} from "../credits/creditPresentation";
import "../credits/PracticeCredits.css";

export const PracticeCreditsPage = () => {
  const sessionId = useAppSelector((state) => state.auth.sessionId);
  const location = useLocation();
  const owner = useAppSelector((state) => state.auth.userId);
  return owner ? (
    <AccountCredits
      key={JSON.stringify([owner, sessionId, location.key])}
      owner={owner}
    />
  ) : null;
};

const AccountCredits = ({ owner }: { owner: string }) => {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const dispatch = useAppDispatch();
  const [params] = useSearchParams();
  const { state } = useLocation();
  const checkout = params.get("checkout");
  const order = params.get("order") ?? undefined;
  const { currentData: settings, isLoading: loadingSettings } =
    useGetMeSettingsQuery();
  const selectedMode =
    settings?.aiMode === STUDIO_CREDITS_MODE &&
    Boolean(settings.studioCreditsAvailable);
  const {
    currentData: wallet,
    error: walletError,
    isError,
    isFetching,
    refetch,
  } = useCreditWallet({ order, enabled: selectedMode });
  const [checkoutMutation] = useCreateStudioCreditCheckoutMutation();
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [checkoutLink, setCheckoutLink] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<CreditPackId>("essential");
  const [checkoutIssue, setCheckoutIssue] = useState<string | null>(null);
  const accountChanged =
    checkoutIssue === "credits.accountChanged" ||
    readCreditError(walletError) === "CREDIT_ACCOUNT_CHANGED";
  const pending = useRef<CreditCheckoutRequest | null>(null);
  const busy = useRef(false);
  const activeRequest = useRef<AbortController | null>(null);
  const radioName = useId();
  const fromCheckout = checkout === "returned" || checkout === "cancelled";
  const orderStatus =
    fromCheckout && !isError && order && wallet?.order?.id === order
      ? wallet.order.status
      : undefined;
  const destination =
    creditReturn(state, owner) ??
    (order && orderStatus ? restoreCreditReturn(order, owner) : undefined);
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

  useLayoutEffect(() => {
    return () => {
      activeRequest.current?.abort();
    };
  }, [selectedMode, accountChanged]);

  useEffect(() => {
    const unlockOnRestore = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      activeRequest.current?.abort();
      busy.current = false;
      setCheckoutLoading(false);
      setCheckoutLink(null);
      if (selectedMode) void refetch();
    };
    window.addEventListener("pageshow", unlockOnRestore);
    return () => window.removeEventListener("pageshow", unlockOnRestore);
  }, [refetch, selectedMode]);

  if (!settings && loadingSettings)
    return <p role="status">{t("credits.loading")}</p>;
  if (!selectedMode) return <Navigate replace to="/settings" />;
  if (accountChanged) {
    return (
      <div className="credit-page">
        <h1>{t("credits.title")}</h1>
        <p role="alert">{t("credits.accountChanged")}</p>
        <button
          className="min-h-11 underline"
          type="button"
          onClick={() => window.location.reload()}
        >
          {t("credits.reload")}
        </button>
      </div>
    );
  }
  if (!wallet || isError) {
    return (
      <div className="credit-page">
        <h1>{t("credits.title")}</h1>
        <p role="status">
          {t(isError ? "credits.loadError" : "credits.loading")}
        </p>
        {isError && (
          <button type="button" onClick={() => void refetch()}>
            {t("credits.refresh")}
          </button>
        )}
      </div>
    );
  }
  const selectedPack = wallet.packs.find((pack) => pack.id === selectedId);

  const reserved = Math.max(0, wallet.balanceMicros - wallet.availableMicros);
  const typed = Math.floor(wallet.availableMicros / wallet.ceilingMicros.typed);
  const audio = Math.floor(wallet.availableMicros / wallet.ceilingMicros.audio);
  const canPractise = !wallet.blocked && (typed > 0 || audio > 0);
  const coverage = () => {
    if (!canPractise) {
      return t("credits.belowMinimum", {
        typed: formatCredits(wallet.ceilingMicros.typed, language),
        audio: formatCredits(wallet.ceilingMicros.audio, language),
      });
    }
    const written = t("credits.coverageWritten", { count: typed });
    if (!audio) {
      return t("credits.coverageTypedOnly", {
        typed: written,
        minimum: formatCredits(wallet.ceilingMicros.audio, language),
      });
    }
    return t("credits.coverageExplanation", {
      typed: written,
      audio: t("credits.coverageAudio", { count: audio }),
    });
  };
  const checkoutDisabled =
    isFetching ||
    checkoutLoading ||
    Boolean(checkoutLink) ||
    wallet.blocked ||
    needsStatusCheck;

  const beginCheckout = async () => {
    if (!selectedPack || busy.current || checkoutDisabled) return;
    const requestScope = new AbortController();
    activeRequest.current = requestScope;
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
      const result = await checkoutMutation({ owner, body: request }).unwrap();
      if (requestScope.signal.aborted) return;
      const url = new URL(result.checkoutUrl);
      if (
        result.orderId !== request.orderId ||
        url.origin !== "https://checkout.stripe.com" ||
        url.username ||
        url.password
      )
        throw new Error(t("credits.checkoutError"));
      rememberCreditReturn(result.orderId, destination);
      checkoutOpened = true;
      setCheckoutLink(url.href);
      window.location.assign(url.href);
    } catch (error) {
      if (requestScope.signal.aborted) return;
      const code = readCreditError(error);
      if (code === "CREDIT_ACCOUNT_CHANGED") {
        pending.current = null;
        dispatch(api.util.invalidateTags(["StudioCredits"]));
        setCheckoutIssue("credits.accountChanged");
      } else if (
        code === "CREDIT_PACK_CHANGED" ||
        code === "CREDIT_CHECKOUT_PAUSED"
      ) {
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
      if (activeRequest.current === requestScope) {
        if (!checkoutOpened) busy.current = false;
        setCheckoutLoading(false);
      }
    }
  };

  return (
    <div className="credit-page">
      {destination && (
        <Link
          className="credit-return mr-5"
          to={destination.practicePath}
          state={destination}
        >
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
            <span>
              {t("credits.balanceLabel", {
                count: wallet.balanceMicros / MICROS_PER_CREDIT,
              })}
            </span>
          </p>
          {reserved > 0 && !wallet.blocked && (
            <p className="credit-reserved" role="status">
              {t("credits.reserved", {
                available: formatCredits(wallet.availableMicros, language),
                amount: formatCredits(reserved, language),
              })}
            </p>
          )}
          {!wallet.blocked && wallet.availableMicros > 0 && (
            <details className="credit-coverage">
              <summary>{t("credits.coverage")}</summary>
              <p>{coverage()}</p>
            </details>
          )}
          {!needsStatusCheck && (
            <button
              className="credit-refresh"
              disabled={isFetching || checkoutLoading}
              type="button"
              onClick={() => void refetch()}
            >
              {t("credits.refreshBalance")}
            </button>
          )}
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
          {canPractise && !destination && (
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
