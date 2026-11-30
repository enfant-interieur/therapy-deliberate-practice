import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { CreditInputMode } from "@deliberate/shared";
import type { StudioCreditWallet } from "../store/api";
import { formatCredits } from "./creditPresentation";

export const PracticeCreditQuote = ({
  wallet,
  inputMode,
  unavailable,
  receiptMicros,
}: {
  wallet?: StudioCreditWallet;
  inputMode: CreditInputMode;
  unavailable: boolean;
  receiptMicros?: number;
}) => {
  const { t, i18n } = useTranslation();
  const maximum = wallet?.ceilingMicros[inputMode];
  return (
    <div className="credit-practice-note">
      {unavailable || wallet?.blocked ? (
        <p>
          {t(
            wallet?.blocked ? "credits.blocked" : "credits.practiceUnavailable",
          )}
        </p>
      ) : !wallet || maximum === undefined ? (
        <p role="status">{t("credits.loadingQuote")}</p>
      ) : typeof receiptMicros === "number" ? (
        <p role="status">
          {t("credits.receipt", {
            amount: formatCredits(receiptMicros, i18n.language),
          })}
        </p>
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
            <Link to="/credits">{t("credits.topUp")}</Link>
          )}
        </>
      )}
    </div>
  );
};
