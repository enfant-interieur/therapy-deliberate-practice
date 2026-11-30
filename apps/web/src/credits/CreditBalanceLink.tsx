import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useGetStudioCreditsQuery } from "../store/api";
import { creditSprite, formatCredits } from "./creditPresentation";
import "./PracticeCredits.css";

export const CreditBalanceLink = () => {
  const { t, i18n } = useTranslation();
  const { currentData: wallet } = useGetStudioCreditsQuery(undefined);
  const balance = wallet
    ? formatCredits(wallet.balanceMicros, i18n.language)
    : "…";
  return (
    <Link
      className="credit-balance-link"
      to="/credits"
      aria-label={
        wallet
          ? t("credits.balanceLink", { amount: balance })
          : t("credits.title")
      }
    >
      <img src={creditSprite} alt="" width="23" height="15" />
      <span>{balance}</span>
    </Link>
  );
};
