import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useCreditReturn } from "./useCreditReturn";
import { useCreditWallet } from "./useCreditWallet";
import {
  creditSprite,
  creditSpriteFallback,
  formatCredits,
} from "./creditPresentation";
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
      <picture>
        <source srcSet={creditSprite} type="image/webp" />
        <img src={creditSpriteFallback} alt="" width="23" height="15" />
      </picture>
      <span>{wallet?.blocked ? "—" : balance}</span>
    </Link>
  );
};
