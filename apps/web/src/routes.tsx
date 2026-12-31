import { usePublishedLibrary } from "./pages/library/usePublishedLibrary";
import { lazy, Suspense, type ReactNode } from "react";
import {
  Link,
  Navigate,
  createBrowserRouter,
  useSearchParams,
} from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { AdminRouteGuard } from "./components/AdminRouteGuard";
import { LocalizedText } from "./components/LocalizedText";
import { UserRouteGuard } from "./components/UserRouteGuard";
import { RouteErrorPage } from "./components/RouteErrorPage";
import { useTranslation } from "react-i18next";
import { STUDIO_CREDITS_MODE } from "@deliberate/shared";
import { useAppSelector } from "./store/hooks";

const GroupPracticeConnection = ({ children }: { children: ReactNode }) => {
  const { t } = useTranslation();
  const mode = useAppSelector((state) => state.settings.aiMode);
  if (mode !== STUDIO_CREDITS_MODE) return children;
  return (
    <section className="mx-auto max-w-xl space-y-4 rounded-3xl border border-white/15 p-6">
      <h1 className="text-2xl font-semibold text-white">
        {t("credits.groupTitle")}
      </h1>
      <p className="text-slate-200">{t("credits.groupDetail")}</p>
      <Link
        className="inline-block rounded-full bg-teal-300 px-5 py-3 font-semibold text-slate-950"
        to="/settings"
      >
        {t("credits.connectionSettings")}
      </Link>
    </section>
  );
};

const LibraryPage = lazy(() =>
  import("./pages/LibraryPage").then((module) => ({
    default: module.LibraryPage,
  })),
);
const LearningPage = lazy(() => import("./pages/learning/LearningPage"));
const RehearsalPage = lazy(() => import("./pages/rehearsal/RehearsalPage"));
const ExerciseDetailPage = lazy(() =>
  import("./pages/ExerciseDetailPage").then((module) => ({
    default: module.ExerciseDetailPage,
  })),
);
const PracticePage = lazy(() =>
  import("./pages/PracticePage").then((module) => ({
    default: module.PracticePage,
  })),
);
const MinigamePlayPage = lazy(() =>
  import("./pages/MinigamesPage").then((module) => ({
    default: module.MinigamePlayPage,
  })),
);
const MinigameHubPage = lazy(() =>
  import("./pages/MinigameHubPage").then((module) => ({
    default: module.MinigameHubPage,
  })),
);
const MinigameSessionDetailPage = lazy(() =>
  import("./pages/MinigameSessionDetailPage").then((module) => ({
    default: module.MinigameSessionDetailPage,
  })),
);
const HistoryPage = lazy(() =>
  import("./pages/HistoryPage").then((module) => ({
    default: module.HistoryPage,
  })),
);
const AdminPortalPage = lazy(() =>
  import("./pages/AdminPortalPage").then((module) => ({
    default: module.AdminPortalPage,
  })),
);
const AdminLibraryPage = lazy(() =>
  import("./pages/AdminLibraryPage").then((module) => ({
    default: module.AdminLibraryPage,
  })),
);
const AdminTaskEditPage = lazy(() =>
  import("./pages/AdminTaskEditPage").then((module) => ({
    default: module.AdminTaskEditPage,
  })),
);
const AdminParseTaskPage = lazy(() =>
  import("./pages/AdminParseTaskPage").then((module) => ({
    default: module.AdminParseTaskPage,
  })),
);
const LoginPage = lazy(() =>
  import("./pages/LoginPage").then((module) => ({ default: module.LoginPage })),
);
const ResetPasswordPage = lazy(() =>
  import("./pages/ResetPasswordPage").then((module) => ({
    default: module.ResetPasswordPage,
  })),
);
const ProfilePage = lazy(() =>
  import("./pages/ProfilePage").then((module) => ({
    default: module.ProfilePage,
  })),
);
const PublicProfilePage = lazy(() =>
  import("./pages/PublicProfilePage").then((module) => ({
    default: module.PublicProfilePage,
  })),
);
const PracticeCreditsPage = lazy(() =>
  import("./pages/PracticeCreditsPage").then((module) => ({
    default: module.PracticeCreditsPage,
  })),
);
const SettingsPage = lazy(() =>
  import("./pages/SettingsPage").then((module) => ({
    default: module.SettingsPage,
  })),
);
const LeaderboardPage = lazy(() =>
  import("./pages/LeaderboardPage").then((module) => ({
    default: module.LeaderboardPage,
  })),
);
const HelpLayout = lazy(() =>
  import("./pages/help/HelpLayout").then((module) => ({
    default: module.HelpLayout,
  })),
);
const GettingStarted = lazy(() =>
  import("./pages/help/pages/GettingStarted").then((module) => ({
    default: module.GettingStarted,
  })),
);
const HowItWorks = lazy(() =>
  import("./pages/help/pages/HowItWorks").then((module) => ({
    default: module.HowItWorks,
  })),
);
const DeliberatePractice = lazy(() =>
  import("./pages/help/pages/DeliberatePractice").then((module) => ({
    default: module.DeliberatePractice,
  })),
);
const About = lazy(() =>
  import("./pages/help/pages/About").then((module) => ({
    default: module.About,
  })),
);
const LocalSuite = lazy(() =>
  import("./pages/help/pages/LocalSuite").then((module) => ({
    default: module.LocalSuite,
  })),
);

const RouteLoading = () => (
  <div
    className="mx-auto flex min-h-[40vh] max-w-6xl items-center justify-center px-6 text-slate-300"
    role="status"
    aria-live="polite"
  >
    <span className="h-5 w-5 animate-spin rounded-full border-2 border-slate-600 border-t-teal-300" />
    <span className="ml-3 text-sm font-medium">
      <LocalizedText i18nKey="route.loading" />
    </span>
  </div>
);

const loadRoute = (content: ReactNode) => (
  <Suspense fallback={<RouteLoading />}>{content}</Suspense>
);

const LibraryEntry = () => {
  const catalogue = usePublishedLibrary();
  return loadRoute(<LibraryPage catalogue={catalogue} />);
};

// AppShell handles sign-in callbacks at the site root. Don't mount the
// catalogue or normalize the URL before it reads the return destination.
const HomeRoute = () => {
  const [params] = useSearchParams();
  if (params.get("error") || params.has("error_description"))
    return <RouteLoading />;
  return <LibraryEntry />;
};

export const router = createBrowserRouter([
  {
    path: "/",
    element: <AppShell />,
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, element: <HomeRoute /> },
      {
        path: "paths/:name?",
        element: loadRoute(<LearningPage view="paths" />),
      },
      { path: "plan", element: loadRoute(<LearningPage view="plan" />) },
      { path: "today", element: loadRoute(<LearningPage view="today" />) },
      { path: "rehearsal", element: loadRoute(<RehearsalPage />) },
      { path: "tasks/:id", element: loadRoute(<ExerciseDetailPage />) },
      { path: "login", element: loadRoute(<LoginPage key="signin" />) },
      {
        path: "signup",
        element: loadRoute(<LoginPage key="signup" mode="signup" />),
      },
      {
        path: "forgot-password",
        element: loadRoute(<LoginPage key="reset" mode="reset" />),
      },
      { path: "reset-password", element: loadRoute(<ResetPasswordPage />) },
      {
        path: "practice/:taskId",
        element: loadRoute(
          <UserRouteGuard>
            <PracticePage />
          </UserRouteGuard>,
        ),
      },
      {
        path: "minigames",
        element: loadRoute(
          <UserRouteGuard>
            <GroupPracticeConnection>
              <MinigameHubPage />
            </GroupPracticeConnection>
          </UserRouteGuard>,
        ),
      },
      {
        path: "minigames/play",
        element: loadRoute(
          <UserRouteGuard>
            <GroupPracticeConnection>
              <MinigamePlayPage />
            </GroupPracticeConnection>
          </UserRouteGuard>,
        ),
      },
      {
        path: "minigames/play/:sessionId",
        element: loadRoute(
          <UserRouteGuard>
            <GroupPracticeConnection>
              <MinigamePlayPage />
            </GroupPracticeConnection>
          </UserRouteGuard>,
        ),
      },
      {
        path: "minigames/session/:sessionId",
        element: loadRoute(
          <UserRouteGuard>
            <MinigameSessionDetailPage />
          </UserRouteGuard>,
        ),
      },
      {
        path: "history",
        element: loadRoute(
          <UserRouteGuard>
            <HistoryPage />
          </UserRouteGuard>,
        ),
      },
      {
        path: "leaderboard",
        element: loadRoute(
          <UserRouteGuard>
            <LeaderboardPage />
          </UserRouteGuard>,
        ),
      },
      {
        path: "profile",
        element: loadRoute(
          <UserRouteGuard>
            <ProfilePage />
          </UserRouteGuard>,
        ),
      },
      {
        path: "profiles/:id",
        element: loadRoute(
          <UserRouteGuard>
            <PublicProfilePage />
          </UserRouteGuard>,
        ),
      },
      {
        path: "settings",
        element: loadRoute(
          <UserRouteGuard>
            <SettingsPage />
          </UserRouteGuard>,
        ),
      },
      {
        path: "credits",
        element: loadRoute(
          <UserRouteGuard>
            <PracticeCreditsPage />
          </UserRouteGuard>,
        ),
      },
      {
        path: "admin",
        element: loadRoute(
          <AdminRouteGuard>
            <AdminPortalPage />
          </AdminRouteGuard>,
        ),
      },
      {
        path: "admin/library",
        element: loadRoute(
          <AdminRouteGuard>
            <AdminLibraryPage />
          </AdminRouteGuard>,
        ),
      },
      {
        path: "admin/tasks/parse",
        element: loadRoute(
          <AdminRouteGuard>
            <AdminParseTaskPage />
          </AdminRouteGuard>,
        ),
      },
      {
        path: "admin/tasks/:id",
        element: loadRoute(
          <AdminRouteGuard>
            <AdminTaskEditPage />
          </AdminRouteGuard>,
        ),
      },
      {
        path: "help",
        element: loadRoute(<HelpLayout />),
        children: [
          { index: true, element: <Navigate to="getting-started" replace /> },
          { path: "getting-started", element: loadRoute(<GettingStarted />) },
          { path: "how-it-works", element: loadRoute(<HowItWorks />) },
          {
            path: "deliberate-practice",
            element: loadRoute(<DeliberatePractice />),
          },
          { path: "about", element: loadRoute(<About />) },
          { path: "local-suite", element: loadRoute(<LocalSuite />) },
        ],
      },
    ],
  },
]);
