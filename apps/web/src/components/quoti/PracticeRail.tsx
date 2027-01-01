import { useTranslation } from "react-i18next";
import { NavLink, useLocation } from "react-router-dom";
import { Wordmark } from "./Identity";
import { Icon } from "./Icon";
import "./PracticeRail.css";

export function PracticeRail({
  admin,
  signedIn,
}: {
  admin: boolean;
  signedIn: boolean;
}) {
  const { t } = useTranslation();
  const { pathname, search } = useLocation();
  return (
    <div className="practice-rail">
      <Wordmark />
      <nav aria-label={t("studio.navigation")}>
        <div>
          <p>{t("room.practice")}</p>
          <NavLink to="/" end>
            <Icon name="chat" />
            {t("appShell.nav.library")}
          </NavLink>
          <NavLink to="/today">
            <Icon name="calendar" />
            {t("quoti.today")}
          </NavLink>
          <NavLink
            to="/rehearsal"
            state={
              pathname === "/"
                ? { libraryReturnTo: pathname + search }
                : undefined
            }
          >
            <Icon name="cube" />
            {t("room.rehearsal")}
          </NavLink>
          <NavLink to="/paths">
            <Icon name="steps" />
            {t("quoti.paths")}
          </NavLink>
          <NavLink to="/minigames">
            <Icon name="spark" />
            {t("appShell.nav.minigames")}
          </NavLink>
        </div>
        <div>
          <p>{t("room.personal")}</p>
          <NavLink to="/plan">
            <Icon name="bookmark" />
            {t("quoti.plan")}
          </NavLink>
          {signedIn && (
            <NavLink to="/history">
              <Icon name="clock" />
              {t("appShell.nav.history")}
            </NavLink>
          )}
          <NavLink to="/leaderboard" aria-label={t("leaderboard.tooltip")}>
            <Icon name="award" />
            {t("appShell.nav.leaderboard")}
          </NavLink>
          {admin && (
            <NavLink to="/admin">
              <Icon name="settings" />
              {t("appShell.nav.admin")}
            </NavLink>
          )}
        </div>
        <div className="rail-support">
          {signedIn && (
            <NavLink to="/settings">
              <Icon name="settings" />
              {t("appShell.nav.settings")}
            </NavLink>
          )}
          <NavLink to="/help">
            <Icon name="help" />
            {t("appShell.nav.help")}
          </NavLink>
        </div>
      </nav>
    </div>
  );
}
