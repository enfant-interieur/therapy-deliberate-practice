import { useVisit } from "../../progress/activity";
import { useLayoutEffect } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useGetAttemptsQuery, useGetTasksQuery } from "../../store/api";
import { Icon } from "../../components/quoti/Icon";
import { PathLinks } from "../../components/quoti/PathLinks";
import { PlanNotice } from "../../components/quoti/PlanActions";
import { catalogueQuery, practicePaths } from "../../practice/catalogue";
import { usePlan } from "../../practice/usePlan";
import { dailyExercise, dayNumber } from "../../practice/schedule";
import { usePracticeDay } from "../../practice/usePracticeDay";
import { DailyFeature, PathDetail } from "./PracticePaths";
import { PracticePlanPage } from "./PracticePlanPage";
import "./Learning.css";

type View = "paths" | "plan" | "today";

export default function LearningPage({ view }: { view: View }) {
  const { t, i18n } = useTranslation();
  const { name } = useParams();
  const { hash } = useLocation();
  const controls = usePlan();
  const day = usePracticeDay();
  const language = i18n.resolvedLanguage ?? i18n.language;
  const catalogue = useGetTasksQuery(catalogueQuery, {
    skip: !controls.authChecked,
  });
  const available = !catalogue.isError && catalogue.currentData;
  useVisit("today", view === "today" && available && dailyExercise(available, language, day) ? String(day) : undefined);
  useVisit("path", view === "paths" && available && name && practicePaths(available, language).some(path => path.key === name) ? name : undefined);
  const history = useGetAttemptsQuery(
    {},
    {
      skip: !controls.owner || (view === "paths" && !name),
      refetchOnMountOrArgChange: true,
    },
  );
  useLayoutEffect(() => {
    if (!hash) window.scrollTo(0, 0);
  }, [name, view, hash]);
  const sectionsReady = Boolean(
    catalogue.currentData &&
    controls.plan &&
    (history.currentData || history.isError),
  );
  useLayoutEffect(() => {
    if (sectionsReady && ["#queue", "#review", "#saved"].includes(hash))
      document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash, sectionsReady]);
  if (catalogue.isError)
    return (
      <div className="qt-notice" role="alert">
        <p>{t("library.errorState.title")}</p>
        <button
          className="studio-secondary"
          onClick={() => void catalogue.refetch()}
        >
          {t("library.errorState.retry")}
        </button>
      </div>
    );
  if (!catalogue.currentData)
    return (
      <p role="status" className="studio-guidance">
        {t("library.loading")}
      </p>
    );
  const tasks = catalogue.currentData;
  const paths = practicePaths(tasks, language);
  const path = paths.find((item) => item.key === name);
  const daily = dailyExercise(tasks, language, day);
  const attempts =
    history.isError || history.isFetching ? undefined : history.currentData;
  const practiced =
    attempts && daily
      ? attempts.some(
          (item) =>
            item.task_id === daily.id &&
            Number.isFinite(Date.parse(item.completed_at)) &&
            dayNumber(new Date(item.completed_at)) === day,
        )
      : false;
  const today = daily ? (
    <DailyFeature
      task={daily}
      controls={controls}
      practiced={practiced}
      compact={view === "plan"}
    />
  ) : (
    <Unavailable message="quoti.noToday" />
  );
  return (
    <div className="qt-learning">
      <PlanNotice controls={controls} />
      {history.isFetching && (
        <p role="status" className="studio-guidance">
          {t("history.loading")}
        </p>
      )}
      {history.isError && (
        <div role="alert" className="qt-notice">
          <p>{t("plan.historyFailed")}</p>
          <button
            className="studio-secondary"
            onClick={() => void history.refetch()}
          >
            {t("history.retry")}
          </button>
        </div>
      )}
      {view === "today" && (
        <>
          <Link to="/" className="qt-text-link">
            <Icon name="back" size={17} />
            {t("appShell.nav.library")}
          </Link>
          {today}
          {paths.length > 0 && (
            <section>
              <h2>{t("quoti.paths")}</h2>
              <PathLinks paths={paths.slice(0, 3)} preview />
            </section>
          )}
        </>
      )}
      {view === "plan" && (
        <PracticePlanPage
          tasks={tasks}
          controls={controls}
          attempts={attempts}
          day={day}
          today={today}
        />
      )}
      {view === "paths" &&
        (!name ? (
          <>
            <header className="learning-intro">
              <p className="studio-eyebrow">{t("studio.library.kicker")}</p>
              <h1>{t("quoti.paths")}</h1>
              <p>{t("paths.intro")}</p>
            </header>
            {paths.length ? (
              <PathLinks paths={paths} />
            ) : (
              <Unavailable message="paths.none" />
            )}
            <Link to="/today" className="qt-text-link">
              {t("quoti.today")}
              <Icon name="arrow" size={17} />
            </Link>
          </>
        ) : path ? (
          <PathDetail
            path={path}
            completed={
              attempts && new Set(attempts.map((result) => result.task_id))
            }
            controls={controls}
          />
        ) : (
          <Unavailable message="paths.missing" />
        ))}
    </div>
  );
}

function Unavailable({ message }: { message: string }) {
  const { t } = useTranslation();
  return (
    <section className="studio-card p-6">
      <h2>{t(message)}</h2>
      <Link to="/" className="qt-text-link">
        {t("quoti.browse")}
        <Icon name="arrow" size={18} />
      </Link>
    </section>
  );
}
