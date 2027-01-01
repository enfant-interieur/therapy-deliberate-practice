import { useTranslation } from "react-i18next";
import { NavLink, useLocation } from "react-router-dom";
import type { useTheme } from "../../hooks/useTheme";
import { useCreditReturn } from "../../credits/useCreditReturn";
import { Drawer } from "../Drawer";
import { Portrait } from "./Portrait";
import { Icon } from "./Icon";
import { TherapyIcon, type TherapyIconName } from "./TherapyIcon";
import { Wordmark, FamilyMenu, ThemeControl } from "./Identity";
import "./PracticeNavigation.css";

type NavigationProps = {
  admin: boolean;
  credits?: "wallet" | "shop";
  account?: { name: string; email?: string | null; portrait?: number | null };
  showLogin: boolean;
  theme: ReturnType<typeof useTheme>;
  onClose: () => void;
  onLogout: () => void;
  onProgress: () => void;
};

export function PracticeNavigation({
  admin,
  credits,
  account,
  showLogin,
  theme,
  onClose,
  onLogout,
  onProgress,
}: NavigationProps) {
  const { t, i18n } = useTranslation();
  const { pathname, search } = useLocation();
  const creditReturn = useCreditReturn();
  const destinations: [string, TherapyIconName, string][] = [
    ["/", "library", t("appShell.nav.library")],
    ["/today", "daily", t("quoti.today")],
    ["/rehearsal", "room", t("room.rehearsal")],
    ["/paths", "paths", t("quoti.paths")],
    ["/minigames", "games", t("appShell.nav.minigames")],
    ["/plan", "plan", t("quoti.plan")],
  ];
  if (account)
    destinations.push(["/history", "history", t("appShell.nav.history")]);
  destinations.push(["/leaderboard", "leaders", t("appShell.nav.leaderboard")]);
  if (admin) destinations.push(["/admin", "admin", t("appShell.nav.admin")]);
  destinations.push(["/help", "help", t("appShell.nav.help")]);
  return (
    <Drawer ariaLabel={t("appShell.nav.menu")} onClose={onClose}>
      <div className="qt-drawer">
        <header>
          <Wordmark onClick={onClose} />
          <button
            type="button"
            className="qt-icon-button"
            aria-label={t("drawer.close")}
            onClick={onClose}
          >
            <Icon name="close" />
          </button>
        </header>
        <nav
          className="practice-destinations"
          aria-label={t("studio.navigation")}
        >
          {credits && (
            <NavLink
              className="drawer-store"
              to="/credits"
              state={creditReturn}
              onClick={onClose}
            >
              <img src="/credits/wallet.svg" alt="" width="35" height="31" />
              <span>
                {t(credits === "wallet" ? "credits.manage" : "credits.buy")}
              </span>
            </NavLink>
          )}
          {destinations.map(([to, icon, title]) => (
            <NavLink
              key={to}
              to={to}
              onClick={onClose}
              end={to === "/"}
              data-dialog-autofocus={to === "/" || undefined}
              state={
                to === "/rehearsal" && pathname === "/"
                  ? { libraryReturnTo: pathname + search }
                  : undefined
              }
            >
              <TherapyIcon name={icon} />
              <span>{title}</span>
            </NavLink>
          ))}
          <button type="button" onClick={onProgress} aria-haspopup="dialog">
            <img width="35" height="35" src="/quoti/progress/cup.webp" alt="" />
            <span>{t("progress.title")}</span>
          </button>
        </nav>
        <FamilyMenu />
        <div className="drawer-account">
          {account && (
            <>
              <NavLink
                to="/profile"
                onClick={onClose}
                aria-label={t("appShell.nav.profile")}
              >
                <Portrait
                  id={account.portrait}
                  size={32}
                  fallback={<TherapyIcon name="profile" />}
                />
                <span>
                  {account.name || t("appShell.nav.profile")}
                  <small>
                    {account.email === account.name
                      ? t("appShell.nav.profile")
                      : account.email}
                  </small>
                </span>
              </NavLink>
              <NavLink to="/settings" onClick={onClose}>
                <TherapyIcon name="settings" />
                {t("appShell.nav.settings")}
              </NavLink>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onLogout();
                }}
              >
                <TherapyIcon name="exit" />
                {t("appShell.nav.logout")}
              </button>
            </>
          )}
          {showLogin && (
            <NavLink to="/login" onClick={onClose}>
              <TherapyIcon name="account" />
              {t("appShell.nav.login")}
            </NavLink>
          )}
        </div>
        <div className="drawer-preferences">
          <TherapyIcon name="language" size={28} />
          <select
            aria-label={t("appShell.language.label")}
            value={i18n.resolvedLanguage ?? i18n.language}
            onChange={(event) => void i18n.changeLanguage(event.target.value)}
          >
            <option value="en">{t("appShell.language.english")}</option>
            <option value="fr">{t("appShell.language.french")}</option>
          </select>
          <ThemeControl {...theme} />
        </div>
      </div>
    </Drawer>
  );
}
