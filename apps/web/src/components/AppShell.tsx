import { Portrait } from "./quoti/Portrait";
import { AccountMenu } from "./quoti/AccountMenu";
import { useTheme } from "../hooks/useTheme";
import { Wordmark, FamilyMenu, ThemeControl } from "./quoti/Identity";
import { PracticeRail } from "./quoti/PracticeRail";
import { Icon } from "./quoti/Icon";
import { useEnvironment } from "./patient-avatar/environments";
import {
  NavLink,
  Outlet,
  useLocation,
  useMatch,
  useNavigate,
} from "react-router-dom";
import { useEffect, useState, type ChangeEvent } from "react";
import { preload } from "react-dom";
import { useTranslation } from "react-i18next";
import { useAppDispatch, useAppSelector } from "../store/hooks";
import {
  api,
  type UserSettings,
  useGetAdminWhoamiQuery,
  useGetMeQuery,
  useGetMeSettingsQuery,
} from "../store/api";
import { setAdminStatus } from "../store/authSlice";
import { signOut } from "../auth/client";
import { useAuthSync } from "../auth/useAuthSync";
import { hydrateSettings } from "../store/settingsSlice";
import { AiSetupModal } from "./AiSetupModal";
import { CreditBalanceLink } from "../credits/CreditBalanceLink";
import { creditSprite } from "../credits/creditPresentation";
import { STUDIO_CREDITS_MODE } from "@deliberate/shared";
import {
  canBuyStudioCredits,
  hasInferenceSetup,
  rememberSetupDismissal,
  wasSetupDismissed,
} from "../inference/setup";
import { Tooltip } from "./Tooltip";
import { Drawer } from "./Drawer";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { useCreditReturn } from "../credits/useCreditReturn";
import { safeInternalReturnTo } from "../utils/safeReturnTo";

const linkClass = "qt-nav-link";

export const AppShell = () => {
  const scene = useEnvironment();
  const returnFromCredits = useCreditReturn();
  const { t, i18n } = useTranslation();
  const dispatch = useAppDispatch();
  const { isAdmin, isAuthenticated, authChecked, email, sessionId, userId } =
    useAppSelector((state) => state.auth);
  const isAppShellHidden = useAppSelector(
    (state) => state.minigames.ui.appShellHidden,
  );
  const { data, isError } = useGetAdminWhoamiQuery();
  const { currentData: profile, isError: profileFailed } = useGetMeQuery(
    userId ?? "",
    {
      skip: !userId,
    },
  );
  const profileData =
    !profileFailed && profile?.id === userId ? profile : undefined;
  const { data: settingsData } = useGetMeSettingsQuery(undefined, {
    skip: !isAuthenticated,
  });
  const navigate = useNavigate();
  const location = useLocation();
  const isRehearsal = useMatch("/rehearsal");
  if (
    isAuthenticated &&
    location.pathname === "/credits" &&
    (!settingsData || settingsData.aiMode === STUDIO_CREDITS_MODE)
  ) {
    preload(creditSprite, { as: "image", type: "image/webp" });
  }
  const isOpenAiSettingsLink =
    location.pathname === "/settings" && location.hash === "#openai-key";
  const isAuthPage = [
    "/login",
    "/signup",
    "/forgot-password",
    "/reset-password",
  ].includes(location.pathname);
  const selectedLanguage = i18n.resolvedLanguage ?? i18n.language;
  const displayName = profileData?.display_name ?? email ?? "";
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [requestedSetupSession, setRequestedSetupSession] = useState<
    string | null
  >(null);
  const [dismissedSetupId, setDismissedSetupId] = useState<string | null>(null);
  // An earlier dismissal should not conceal a newly available credits option.
  const setupDismissalId =
    sessionId && canBuyStudioCredits(settingsData)
      ? sessionId + ":studio-credits"
      : sessionId;
  const shouldOfferSetup =
    setupDismissalId &&
    authChecked &&
    isAuthenticated &&
    settingsData &&
    (requestedSetupSession === sessionId ||
      (!isAuthPage &&
        !isOpenAiSettingsLink &&
        location.pathname !== "/help/local-suite" &&
        !isRehearsal &&
        !location.pathname.startsWith("/admin") &&
        !isAppShellHidden &&
        dismissedSetupId !== setupDismissalId &&
        !wasSetupDismissed(setupDismissalId) &&
        !hasInferenceSetup(settingsData)));
  useAuthSync();
  const [logoutFailed, setLogoutFailed] = useState(false);
  const theme = useTheme();
  const compact = useMediaQuery("(max-width: 610px)");
  const isMobile = useMediaQuery("(max-width: 1040px)");
  // Keep the wide stage in the player, practice, games and admin tools.
  const rail =
    !isMobile &&
    !isAppShellHidden &&
    !/^\/(?:admin|practice|minigames|rehearsal)(?:\/|$)/.test(
      location.pathname,
    );

  const handleLanguageChange = (event: ChangeEvent<HTMLSelectElement>) => {
    void i18n.changeLanguage(event.target.value);
  };

  useEffect(() => {
    if (location.pathname === "/reset-password") return;
    const url = new URL(window.location.href);
    const error = url.searchParams.get("error");
    if (!error && !url.searchParams.has("error_description")) return;
    const returnTo =
      safeInternalReturnTo(url.searchParams.get("returnTo")) ?? "/";
    navigate(
      `/login?returnTo=${encodeURIComponent(returnTo)}&authError=${error === "access_denied" ? "denied" : "failed"}`,
      { replace: true },
    );
  }, [navigate, location.key, location.pathname]);

  useEffect(() => {
    if (settingsData) {
      dispatch(hydrateSettings(settingsData));
    }
  }, [settingsData, dispatch]);

  useEffect(() => {
    if (data) {
      dispatch(
        setAdminStatus({
          isAdmin: data.isAdmin,
          email: data.email,
          isAuthenticated: data.isAuthenticated,
        }),
      );
    } else if (isError) {
      dispatch(
        setAdminStatus({
          isAdmin: false,
          email: null,
          isAuthenticated: false,
        }),
      );
    }
  }, [data, isError, dispatch]);

  useEffect(() => {
    setIsDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!isMobile) {
      setIsDrawerOpen(false);
    }
  }, [isMobile]);

  const handleLogout = async () => {
    setLogoutFailed(false);
    try {
      await signOut();
    } catch {
      setLogoutFailed(true);
    }
  };

  const openAiSetup = () => {
    if (!sessionId) {
      navigate(
        `/login?returnTo=${encodeURIComponent(location.pathname + location.search)}`,
      );
      return;
    }
    setRequestedSetupSession(sessionId);
  };

  const closeAiSetup = () => {
    if (setupDismissalId) {
      rememberSetupDismissal(setupDismissalId);
      setDismissedSetupId(setupDismissalId);
    }
    setRequestedSetupSession(null);
  };

  const completeAiSetup = (settings: UserSettings) => {
    dispatch(
      api.util.updateQueryData("getMeSettings", undefined, () => settings),
    );
    dispatch(hydrateSettings(settings));
    closeAiSetup();
    if (settings.aiMode === STUDIO_CREDITS_MODE) {
      navigate("/credits", { state: returnFromCredits });
    }
  };

  const handleDrawerMinigames = () => {
    setIsDrawerOpen(false);
    navigate("/minigames");
  };

  const navItems = [
    { key: "library", label: t("appShell.nav.library"), to: "/", exact: true },
    { key: "today", label: t("quoti.today"), to: "/today" },
    { key: "rehearsal", label: t("room.rehearsal"), to: "/rehearsal" },
    { key: "paths", label: t("quoti.paths"), to: "/paths" },
    { key: "plan", label: t("quoti.plan"), to: "/plan" },
    ...(isAdmin
      ? [{ key: "admin", label: t("appShell.nav.admin"), to: "/admin" }]
      : []),
    {
      key: "minigames",
      label: t("appShell.nav.minigames"),
      onClick: handleDrawerMinigames,
    },
    { key: "leaderboard", label: t("leaderboard.tooltip"), to: "/leaderboard" },
    { key: "help", label: t("appShell.nav.help"), to: "/help" },
  ];

  return (
    <div
      className="studio-shell min-h-screen"
      data-workspace={rail ? "rail" : undefined}
      data-scene={scene?.match ? scene.id : undefined}
    >
      <a className="studio-skip" href="#studio-main">
        {t("studio.skip")}
      </a>
      {shouldOfferSetup && settingsData && (
        <AiSetupModal
          key={sessionId}
          settings={settingsData}
          resumeLocal={
            settingsData.aiMode === "local_only" &&
            requestedSetupSession !== sessionId
          }
          onClose={closeAiSetup}
          onComplete={completeAiSetup}
        />
      )}
      {rail && <PracticeRail admin={isAdmin} signedIn={isAuthenticated} />}
      {!isAppShellHidden && (
        <header className="studio-header sticky top-0 z-20">
          <div className="qt-frame qt-top">
            {rail ? <FamilyMenu /> : <Wordmark />}
            <nav
              className="qt-navigation"
              aria-label={t(rail ? "room.tools" : "studio.navigation")}
            >
              {!isMobile && (
                <>
                  {!rail && (
                    <>
                      <NavLink to="/" className={linkClass} end>
                        {t("appShell.nav.library")}
                      </NavLink>
                      <NavLink to="/paths" className={linkClass}>
                        {t("quoti.paths")}
                      </NavLink>
                      {isAdmin && (
                        <NavLink to="/admin" className={linkClass}>
                          {t("appShell.nav.admin")}
                        </NavLink>
                      )}
                      <button
                        type="button"
                        onClick={() => navigate("/minigames")}
                        className={linkClass}
                      >
                        {t("appShell.nav.minigames")}
                      </button>
                      <FamilyMenu />
                      <span className="qt-nav-spacer" />
                      <Tooltip label={t("leaderboard.tooltip")}>
                        <NavLink
                          to="/leaderboard"
                          className="qt-icon-button"
                          aria-label={t("leaderboard.tooltip")}
                        >
                          <Icon name="award" />
                        </NavLink>
                      </Tooltip>
                      <NavLink
                        to="/help"
                        className="qt-icon-button"
                        aria-label={t("appShell.nav.help")}
                      >
                        <Icon name="help" />
                      </NavLink>
                    </>
                  )}
                  <label className="qt-locale">
                    <span className="sr-only">
                      {t("appShell.language.label")}
                    </span>
                    <select
                      id="language-select"
                      value={selectedLanguage}
                      onChange={handleLanguageChange}
                    >
                      <option
                        value="en"
                        aria-label={t("appShell.language.english")}
                      >
                        {t("quoti.en")}
                      </option>
                      <option
                        value="fr"
                        aria-label={t("appShell.language.french")}
                      >
                        {t("quoti.fr")}
                      </option>
                    </select>
                    <Icon name="chevron" size={13} />
                  </label>
                </>
              )}
              {!compact && <ThemeControl {...theme} />}
              {!rail && (
                <NavLink
                  to="/plan"
                  className="qt-plan-link"
                  aria-label={t("quoti.plan")}
                >
                  <Icon name="bookmark" size={18} />
                  <span>{t("quoti.plan")}</span>
                </NavLink>
              )}
              {isAuthenticated &&
                settingsData?.studioCreditsAvailable &&
                settingsData.aiMode === STUDIO_CREDITS_MODE && (
                  <CreditBalanceLink />
                )}
              {authChecked && !isAuthenticated && !isAuthPage && (
                <NavLink to="/login" className="qt-login">
                  {t("appShell.nav.login")}
                </NavLink>
              )}
              {isMobile ? (
                <button
                  type="button"
                  onClick={() => setIsDrawerOpen(true)}
                  className="qt-icon-button qt-mobile-menu"
                  aria-label={t("appShell.nav.menu")}
                >
                  <Icon name="menu" size={22} />
                </button>
              ) : (
                authChecked &&
                isAuthenticated && (
                  <AccountMenu
                    key={sessionId}
                    portrait={profileData?.portrait}
                    email={email}
                    displayName={displayName}
                    logout={() => void handleLogout()}
                  />
                )
              )}
            </nav>
          </div>
          {isAuthenticated &&
            !rail &&
            ["/history", "/settings", "/profile", "/credits"].includes(
              location.pathname,
            ) && (
              <nav
                className="studio-toolbar qt-frame"
                aria-label={t("studio.workspace")}
              >
                <NavLink to="/profile">
                  <Icon name="user" size={16} />
                  {t("appShell.nav.profile")}
                </NavLink>
                <NavLink to="/history">
                  <Icon name="clock" size={16} />
                  {t("appShell.nav.history")}
                </NavLink>
                <NavLink to="/settings">
                  <Icon name="settings" size={16} />
                  {t("appShell.nav.settings")}
                </NavLink>
              </nav>
            )}
        </header>
      )}
      <Drawer
        open={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        ariaLabel={t("appShell.nav.menu")}
      >
        <div className="qt-drawer flex flex-col gap-4">
          <div className="flex items-center justify-between">
            {isAuthenticated && (
              <Portrait id={profileData?.portrait} size={36} />
            )}
            <h2 className="studio-heading text-2xl">{t("appShell.title")}</h2>
            {compact && <ThemeControl {...theme} />}
            <button
              type="button"
              className="qt-icon-button"
              aria-label={t("drawer.close")}
              onClick={() => setIsDrawerOpen(false)}
            >
              <Icon name="close" />
            </button>
          </div>
          <div className="space-y-1">
            {navItems.map((item) =>
              item.to ? (
                <NavLink
                  key={item.key}
                  data-dialog-autofocus={item.key === "library" || undefined}
                  to={item.to}
                  end={item.exact}
                  className="flex items-center justify-between rounded-2xl border border-white/5 bg-white/5 px-4 py-3 text-sm font-semibold text-white/80 transition hover:border-white/20 hover:bg-white/10 hover:text-white"
                  onClick={() => setIsDrawerOpen(false)}
                >
                  {item.label}
                </NavLink>
              ) : (
                <button
                  key={item.key}
                  type="button"
                  onClick={item.onClick}
                  className="flex w-full items-center justify-between rounded-2xl border border-white/5 bg-white/5 px-4 py-3 text-left text-sm font-semibold text-white/80 transition hover:border-white/20 hover:bg-white/10 hover:text-white"
                >
                  {item.label}
                </button>
              ),
            )}
          </div>
          <div className="mt-auto space-y-4 rounded-3xl border border-white/10 bg-white/5 p-4">
            <div>
              <p className="text-xs uppercase tracking-[0.3em] text-slate-400">
                {t("appShell.language.label")}
              </p>
              <select
                aria-label={t("appShell.language.label")}
                className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-950/60 px-3 py-2 text-sm text-white"
                value={selectedLanguage}
                onChange={handleLanguageChange}
              >
                <option value="en">{t("appShell.language.english")}</option>
                <option value="fr">{t("appShell.language.french")}</option>
              </select>
            </div>
            {authChecked && !isAuthenticated && !isAuthPage && (
              <NavLink
                to="/login"
                className="flex w-full items-center justify-center rounded-full bg-teal-400 px-4 py-2 text-sm font-semibold text-slate-950"
                onClick={() => setIsDrawerOpen(false)}
              >
                {t("appShell.nav.login")}
              </NavLink>
            )}
            {authChecked && isAuthenticated && (
              <div className="space-y-2">
                <div>
                  <p className="text-xs uppercase tracking-[0.2em] text-teal-300">
                    {t("appShell.nav.profile")}
                  </p>
                  <p className="text-sm font-semibold text-white">
                    {displayName || " "}
                  </p>
                  <p className="text-xs text-slate-400">{email ?? " "}</p>
                </div>
                <div className="grid gap-2">
                  <NavLink
                    to="/profile"
                    className="rounded-2xl border border-white/10 bg-white/5 px-3 py-2 text-sm font-semibold text-white/80"
                    onClick={() => setIsDrawerOpen(false)}
                  >
                    {t("appShell.nav.profile")}
                  </NavLink>
                  <NavLink
                    to="/settings"
                    className="rounded-2xl border border-white/10 bg-white/5 px-3 py-2 text-sm font-semibold text-white/80"
                    onClick={() => setIsDrawerOpen(false)}
                  >
                    {t("appShell.nav.settings")}
                  </NavLink>
                  <NavLink
                    to="/history"
                    className="rounded-2xl border border-white/10 bg-white/5 px-3 py-2 text-sm font-semibold text-white/80"
                    onClick={() => setIsDrawerOpen(false)}
                  >
                    {t("appShell.nav.history")}
                  </NavLink>
                  <button
                    type="button"
                    className="rounded-2xl border border-white/10 bg-white/5 px-3 py-2 text-left text-sm font-semibold text-white/80"
                    onClick={() => {
                      setIsDrawerOpen(false);
                      void handleLogout();
                    }}
                  >
                    {t("appShell.nav.logout")}
                  </button>
                </div>
              </div>
            )}
          </div>
          <FamilyMenu inline />
        </div>
      </Drawer>
      <main
        id="studio-main"
        tabIndex={-1}
        className={
          isAppShellHidden
            ? "w-full p-0"
            : location.pathname === "/"
              ? "qt-home"
              : "studio-main mx-auto max-w-6xl px-6 pb-16"
        }
      >
        {logoutFailed && (
          <p role="alert" className="mb-4 text-rose-200">
            {t("auth.errors.signOut")}
          </p>
        )}
        <Outlet
          context={{
            openAiSetup,
            needsConnection: Boolean(
              isAuthenticated &&
              settingsData &&
              !hasInferenceSetup(settingsData) &&
              !shouldOfferSetup,
            ),
          }}
        />
      </main>
    </div>
  );
};
