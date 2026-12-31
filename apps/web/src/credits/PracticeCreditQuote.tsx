import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { CreditInputMode } from "@deliberate/shared";
import type { StudioCreditWallet } from "../store/api";
import { useCreditReturn } from "./useCreditReturn";
import { formatCredits } from "./creditPresentation";

export const PracticeCreditQuote = ({
  wallet,
  inputMode,
  unavailable,
  refresh,
  receiptMicros,
}: {
  wallet?: StudioCreditWallet;
  inputMode: CreditInputMode;
  unavailable: boolean;
  refresh?: () => void;
  receiptMicros?: number;
}) => {
  const { t, i18n } = useTranslation();
  const returnTo = useCreditReturn();
  const maximum = wallet?.ceilingMicros[inputMode];
  return (
    <div className="credit-practice-note">
      {typeof receiptMicros === "number" && (
        <p role="status">
          {t("credits.receipt", {
            amount: formatCredits(receiptMicros, i18n.language),
          })}
        </p>
      )}
      {unavailable || wallet?.blocked ? (
        <p role="status">
          {t(
            wallet?.blocked ? "credits.blocked" : "credits.practiceUnavailable",
          )}{" "}
          {refresh && (
            <button
              className="min-h-11 underline"
              type="button"
              onClick={refresh}
            >
              {t("credits.refresh")}
            </button>
          )}
        </p>
      ) : !wallet || maximum === undefined ? (
        <p role="status">{t("credits.loadingQuote")}</p>
      ) : (
        <>
          <p>
            {t("credits.quote", {
              amount: formatCredits(maximum, i18n.language, true),
            })}
          </p>
          {inputMode === "audio" && (
            <p>
              {t("credits.recordingLimit", {
                minutes: wallet.maxAudioSeconds / 60,
              })}
            </p>
          )}
          {wallet.availableMicros < maximum && (
            <p>
              {wallet.balanceMicros >= maximum
                ? t("credits.reservedQuote")
                : !wallet.packs.length
                  ? t("credits.noTopUp")
                  : null}{" "}
              <Link to="/credits" state={returnTo}>
                {t(
                  wallet.balanceMicros < maximum && wallet.packs.length
                    ? "credits.topUp"
                    : "credits.manage",
                )}
              </Link>{" "}
              {refresh && (
                <button
                  className="min-h-11 underline"
                  type="button"
                  onClick={refresh}
                >
                  {t("credits.refreshBalance")}
                </button>
              )}
            </p>
          )}
        </>
      )}
    </div>
  );
};
