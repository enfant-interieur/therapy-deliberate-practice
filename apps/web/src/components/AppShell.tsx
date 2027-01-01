import { CaptureContext } from "../hooks/useCaptureGuard";
import { ActivityContext } from "../progress/activity";
import { useProgress } from "../progress/useProgress";
import { ProgressBar } from "../progress/ProgressBar";
import { ProgressDialog } from "../progress/ProgressDialog";
import { TherapyIcon } from "./quoti/TherapyIcon";
import { AccountMenu } from "./quoti/AccountMenu";
import { useTheme } from "../hooks/useTheme";
import { Wordmark, ThemeControl } from "./quoti/Identity";
import { PracticeNavigation } from "./quoti/PracticeNavigation";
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
  useGetCreditPacksQuery,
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
import { useMediaQuery } from "../hooks/useMediaQuery";
import { useCreditReturn } from "../credits/useCreditReturn";
import { safeInternalReturnTo } from "../utils/safeReturnTo";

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
  const { currentData: guestOffers, isError: offersFailed } =
    useGetCreditPacksQuery(undefined, {
      skip: !authChecked || isAuthenticated,
      refetchOnFocus: true,
      refetchOnReconnect: true,
    });
  const showWallet =
    isAuthenticated &&
    settingsData?.studioCreditsAvailable &&
    settingsData.aiMode === STUDIO_CREDITS_MODE;
  const showShop =
    authChecked &&
    (isAuthenticated
      ? canBuyStudioCredits(settingsData)
      : !offersFailed && Boolean(guestOffers?.length));
  const navigate = useNavigate();
  const location = useLocation();
  const isRehearsal = useMatch("/rehearsal");
  if (location.pathname === "/credits" && (showWallet || showShop)) {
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
  const [showProgress, setShowProgress] = useState(false);
  const progress = useProgress();
  const [activeCaptures, setActiveCaptures] = useState(0);
  const capturing = activeCaptures > 0;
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
        location.pathname !== "/credits" &&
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
    setShowProgress(false);
  }, [location.pathname, sessionId, capturing]);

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

  const showLogin = authChecked && !isAuthenticated && !isAuthPage;

  return (
    <ActivityContext.Provider value={progress.earn}>
      <div
        className="studio-shell min-h-screen"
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
        {!isAppShellHidden && (
          <header className="studio-header sticky top-0 z-20">
            <div className="qt-frame qt-top">
              <button
                type="button"
                onClick={(event) => {
                  event.currentTarget.focus();
                  setIsDrawerOpen(true);
                }}
                disabled={capturing}
                className="qt-icon-button menu-trigger"
                aria-label={t("appShell.nav.menu")}
                aria-haspopup="dialog"
                aria-expanded={isDrawerOpen}
                aria-controls={isDrawerOpen ? "practice-drawer" : undefined}
              >
                <TherapyIcon name="menu" size={32} />
              </button>
              <Wordmark />
              <nav className="qt-navigation" aria-label={t("room.tools")}>
                {!isAuthPage && !location.pathname.startsWith("/admin") && (
                  <ProgressBar
                    key={"progress-" + (sessionId ?? "visitor")}
                    progress={progress}
                    open={() => setShowProgress(true)}
                    expanded={showProgress}
                    disabled={capturing}
                  />
                )}
                {!isMobile && (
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
                )}
                {!compact && <ThemeControl {...theme} />}
                <NavLink
                  to="/plan"
                  className="qt-plan-link"
                  aria-label={t("quoti.plan")}
                >
                  <TherapyIcon name="plan" size={24} />
                  <span>{t("quoti.plan")}</span>
                </NavLink>
                {showWallet ? (
                  <CreditBalanceLink />
                ) : (
                  showShop &&
                  !isAuthPage &&
                  !location.pathname.startsWith("/admin") && (
                    <NavLink
                      className="credit-shop-link"
                      to="/credits"
                      aria-label={t("credits.buy")}
                      title={t("credits.buy")}
                      state={returnFromCredits}
                    >
                      <img
                        src="/credits/wallet.svg"
                        width="31"
                        height="27"
                        alt=""
                      />
                      <span>{t("credits.buy")}</span>
                    </NavLink>
                  )
                )}
                {showLogin && (
                  <NavLink to="/login" className="qt-login">
                    {t("appShell.nav.login")}
                  </NavLink>
                )}
                {!isMobile && authChecked && isAuthenticated && (
                  <AccountMenu
                    key={sessionId}
                    portrait={profileData?.portrait}
                    email={email}
                    displayName={displayName}
                    logout={() => void handleLogout()}
                  />
                )}
              </nav>
            </div>
            {isAuthenticated &&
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
        {!capturing && showProgress && (
          <ProgressDialog
            key={"progress-dialog-" + sessionId}
            progress={progress}
            close={() => setShowProgress(false)}
          />
        )}
        {!capturing && isDrawerOpen && (
          <PracticeNavigation
            admin={Boolean(isAdmin)}
            credits={showWallet ? "wallet" : showShop ? "shop" : undefined}
            theme={theme}
            account={
              authChecked && isAuthenticated
                ? { name: displayName, email, portrait: profileData?.portrait }
                : undefined
            }
            showLogin={showLogin}
            onProgress={() => {
              setIsDrawerOpen(false);
              setShowProgress(true);
            }}
            onClose={() => setIsDrawerOpen(false)}
            onLogout={() => void handleLogout()}
          />
        )}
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
          <CaptureContext.Provider value={setActiveCaptures}>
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
          </CaptureContext.Provider>
        </main>
      </div>
    </ActivityContext.Provider>
  );
};
