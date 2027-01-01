import { useVisit } from "../progress/activity";
import { IllustratedHeading } from "../components/quoti/IllustratedHeading";
import { useState } from "react";
import { AttemptReview } from "./history/AttemptReview";
import { chronological } from "./history/comparisons";
import { formatDateTime } from "../utils/scoreFormatters";
import { Icon } from "../components/quoti/Icon";
import "./history/History.css";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useGetAttemptsQuery } from "../store/api";

export const HistoryPage = () => {
  const { t, i18n } = useTranslation();
  const [selected, setSelected] = useState<string>();
  useVisit("history", selected);
  const [taskFilter, setTaskFilter] = useState("");
  const { data, isLoading, isFetching, isError, refetch } = useGetAttemptsQuery(
    {},
  );

  const ordered = isError
    ? []
    : [...(data ?? [])].sort((a, b) => chronological(b, a));
  const tasks = new Map(ordered.map((item) => [item.task_id, item.task_title]));
  const visible = tasks.has(taskFilter)
    ? ordered.filter((item) => item.task_id === taskFilter)
    : ordered;
  return (
    <div className="space-y-8 qt-history">
      <IllustratedHeading
        scene="journal"
        eyebrow={t("quoti.plan")}
        title={t("history.title")}
        summary={t("history.subtitle")}
      />
      {!isLoading && !isError && data && data.length > 0 && (
        <section
          className="history-counts"
          aria-label={t("studio.progress.label")}
        >
          <div className="studio-metric">
            <strong>{visible.length}</strong>
            <span>{t("studio.progress.attempts")}</span>
          </div>
          <div className="studio-metric">
            <strong>
              {new Set(visible.map((attempt) => attempt.task_id)).size}
            </strong>
            <span>{t("studio.progress.skills")}</span>
          </div>
          <div className="studio-metric">
            <strong>
              {visible.filter((attempt) => attempt.overall_pass).length}
            </strong>
            <span>{t("studio.progress.passed")}</span>
          </div>
        </section>
      )}
      <p className="studio-guidance">{t("studio.progress.guidance")}</p>
      <section className="studio-card p-5 sm:p-6">
        {isLoading && (
          <p className="text-sm text-slate-400">{t("history.loading")}</p>
        )}
        {!isLoading && isError && (
          <div
            className="rounded-2xl border border-rose-400/30 bg-rose-500/10 p-4"
            role="alert"
          >
            <p className="text-sm font-semibold text-rose-100">
              {t("history.error")}
            </p>
            <button
              type="button"
              className="mt-3 rounded-full border border-rose-200/40 px-4 py-2 text-sm font-semibold text-rose-100 transition hover:border-rose-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-300 disabled:cursor-wait disabled:opacity-60"
              onClick={() => void refetch()}
              disabled={isFetching}
            >
              {isFetching ? t("history.retrying") : t("history.retry")}
            </button>
          </div>
        )}
        {!isLoading && !isError && (!data || data.length === 0) && (
          <p className="text-sm text-slate-400">{t("history.empty")}</p>
        )}
        {tasks.size > 1 && (
          <label className="history-filter">
            {t("review.filter")}
            <select
              value={tasks.has(taskFilter) ? taskFilter : ""}
              onChange={(e) => {
                setSelected(undefined);
                setTaskFilter(e.target.value);
              }}
            >
              <option value="">{t("review.all")}</option>
              {[...tasks].map(([id, title]) => (
                <option key={id} value={id}>
                  {title}
                </option>
              ))}
            </select>
          </label>
        )}
        {visible.map((attempt, index) => {
          const date = formatDateTime(
            Date.parse(attempt.completed_at),
            i18n.language,
          );
          const open = selected === attempt.id;
          return (
            <article className="history-row" key={attempt.id}>
              <div className="history-row-heading">
                <div>
                  <p>
                    {t("history.completedLabel", { date })} ·{" "}
                    {t("history.exampleDifficulty", {
                      difficulty: attempt.example_difficulty,
                    })}
                  </p>
                  <h2>{attempt.task_title}</h2>
                  <div className="history-refs">
                    <Link
                      to={"/tasks/" + encodeURIComponent(attempt.task_id)}
                      state={{ learningReturn: "/history" }}
                    >
                      {t("history.viewTask")}
                    </Link>
                    {attempt.session_id && (
                      <Link
                        to={
                          "/practice/" +
                          encodeURIComponent(attempt.task_id) +
                          "?session=" +
                          encodeURIComponent(attempt.session_id)
                        }
                        state={{ learningReturn: "/history" }}
                      >
                        {t("history.viewSession")}
                      </Link>
                    )}
                  </div>
                </div>
                <div className="history-score">
                  <strong>
                    {t("history.scoreLabel", {
                      score: attempt.overall_score.toLocaleString(
                        i18n.language,
                        { minimumFractionDigits: 1, maximumFractionDigits: 1 },
                      ),
                    })}
                  </strong>
                  <span
                    className={
                      attempt.overall_pass
                        ? "text-emerald-300"
                        : "text-rose-300"
                    }
                  >
                    {t(
                      attempt.overall_pass
                        ? "history.statusPassed"
                        : "history.statusNeedsWork",
                    )}
                  </span>
                  {attempt.score_trust === "local_unverified" && (
                    <span className="text-amber-200">
                      {t("history.localUnverified")}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="studio-secondary"
                  aria-expanded={open}
                  aria-label={t(open ? "review.closeFor" : "review.openFor", {
                    title: attempt.task_title,
                    date,
                    position: index + 1,
                  })}
                  onClick={() => setSelected(open ? undefined : attempt.id)}
                >
                  {t(open ? "review.close" : "review.open")}
                  <Icon name="chevron" size={16} />
                </button>
              </div>
              {open && <AttemptReview attempt={attempt} attempts={ordered} />}
            </article>
          );
        })}
      </section>
    </div>
  );
};
