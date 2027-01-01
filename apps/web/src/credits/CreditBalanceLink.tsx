import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useCreditReturn } from "./useCreditReturn";
import { useCreditWallet } from "./useCreditWallet";
import { formatCredits } from "./creditPresentation";
import "./PracticeCredits.css";

export const CreditBalanceLink = () => {
  const { t, i18n } = useTranslation();
  const returnTo = useCreditReturn();
  const { currentData, isError } = useCreditWallet({ refreshOnEntry: false });
  const wallet = isError ? undefined : currentData;
  const reserved = wallet && wallet.availableMicros < wallet.balanceMicros;
  const balance = wallet
    ? formatCredits(wallet.availableMicros, i18n.language)
    : "…";
  return (
    <Link
      className="credit-balance-link"
      to="/credits"
      state={returnTo}
      title={
        wallet?.packs.length && !wallet.blocked
          ? t("credits.buy")
          : t("credits.title")
      }
      aria-label={
        wallet
          ? t(
              wallet.blocked
                ? "credits.blocked"
                : reserved
                  ? "credits.availableLink"
                  : "credits.balanceLink",
              { amount: balance },
            )
          : t("credits.title")
      }
    >
      <img src="/credits/wallet.svg" width="29" height="26" alt="" />
      {wallet && wallet.packs.length > 0 && !wallet.blocked && (
        <span className="credit-add-label" aria-hidden="true">
          {t("credits.buy")}
        </span>
      )}
      <span>{wallet?.blocked ? "—" : balance}</span>
    </Link>
  );
};
