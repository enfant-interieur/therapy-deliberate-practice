import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { QUEUE_LIMIT, type Task } from "@deliberate/shared";
import type { PracticePath } from "../../practice/catalogue";
import { artFor } from "../../practice/catalogue";
import type { PlanControls } from "../../practice/usePlan";
import { Icon } from "../../components/quoti/Icon";
import { ExerciseSummary } from "../../components/quoti/ExerciseSummary";
import { PlanActions } from "../../components/quoti/PlanActions";

type TaskProps = { task: Task; controls: PlanControls };
export function DailyFeature({
  task,
  controls,
  practiced,
  compact,
}: TaskProps & { practiced: boolean; compact: boolean }) {
  const { t } = useTranslation();
  const Heading = compact ? "h2" : "h1";
  const { pathname } = useLocation();
  return (
    <section className="daily-feature">
      <img
        src={"/quoti/art/" + artFor(task) + ".webp"}
        width="440"
        height="291"
        alt=""
      />
      <div>
        <p className="studio-eyebrow">
          <Icon name={practiced ? "check" : "calendar"} size={17} />
          {t(practiced ? "plan.ready" : "quoti.today")}
        </p>
        <Heading>{task.title}</Heading>
        <ExerciseSummary key={task.id} task={task} />
        <div className="learning-actions">
          <Link
            to={"/practice/" + encodeURIComponent(task.id)}
            state={{ learningReturn: pathname }}
            className={
              compact && !controls.owner ? "studio-secondary" : "studio-primary"
            }
          >
            {t(practiced ? "paths.again" : "plan.startToday")}
            <Icon name="arrow" size={17} />
          </Link>
          <Link
            className="qt-text-link"
            to={"/tasks/" + encodeURIComponent(task.id)}
            state={{ learningReturn: pathname }}
          >
            {t("firstPractice.preview")}
          </Link>
          <PlanActions task={task} controls={controls} />
        </div>
        <small>{t("quoti.todayNote")}</small>
      </div>
    </section>
  );
}

export function PathDetail({
  path,
  completed,
  controls,
}: {
  path: PracticePath;
  completed?: Set<string>;
  controls: PlanControls;
}) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const waitingForHistory = Boolean(controls.owner && !completed);
  const remaining = path.tasks.filter((item) => !completed?.has(item.id));
  const done = path.tasks.length - remaining.length;
  const next = remaining[0] ?? path.tasks[0];
  const queue = controls.plan?.queue;
  const additions = remaining
    .map((item) => item.id)
    .filter((id) => !queue?.includes(id));
  const full = queue && queue.length + additions.length > QUEUE_LIMIT;
  return (
    <>
      <Link to="/paths" className="qt-text-link">
        <Icon name="back" size={17} />
        {t("quoti.allPaths")}
      </Link>
      <header className="daily-feature path-banner">
        <img
          src={"/quoti/art/" + path.image + ".webp"}
          alt=""
          width="440"
          height="291"
        />
        <div>
          <p className="studio-eyebrow">
            {t("paths." + path.key + ".label")} ·{" "}
            {t("paths.steps", { count: path.tasks.length })}
          </p>
          <h1>{t("paths." + path.key + ".title")}</h1>
          <p>{t("paths." + path.key + ".description")}</p>
          {completed && (
            <div className="path-progress">
              <progress
                aria-label={t("quoti.paths")}
                max={path.tasks.length}
                value={done}
              />
              <span>
                {t("paths.progress", { done, total: path.tasks.length })}
              </span>
            </div>
          )}
          {!waitingForHistory && (
            <div className="learning-actions">
              <Link
                className="studio-primary"
                to={"/practice/" + encodeURIComponent(next.id)}
                state={{ learningReturn: pathname }}
              >
                {t(
                  !remaining.length
                    ? "paths.again"
                    : done
                      ? "paths.next"
                      : "paths.start",
                )}
                <Icon name="arrow" size={18} />
              </Link>
              {queue &&
                remaining.length > 0 &&
                (additions.length > 0 ? (
                  <button
                    type="button"
                    disabled={controls.pending || Boolean(full)}
                    className="studio-secondary"
                    onClick={() =>
                      void controls.change({ queue: [...queue, ...additions] })
                    }
                  >
                    {t("plan.addPath")}
                  </button>
                ) : (
                  <Link className="qt-text-link" to="/plan">
                    {t("plan.inQueue")} <Icon name="check" size={16} />
                  </Link>
                ))}
            </div>
          )}
          {!waitingForHistory && full && <small>{t("plan.queueFull")}</small>}
        </div>
      </header>
      <ol className="plan-rows">
        {path.tasks.map((task, index) => (
          <li
            key={task.id}
            className="plan-row"
            aria-current={
              !waitingForHistory && next === task && remaining.length
                ? "step"
                : undefined
            }
          >
            <span className="plan-step">
              {completed?.has(task.id) ? (
                <>
                  <span className="sr-only">{t("paths.done")}</span>
                  <Icon name="check" />
                </>
              ) : (
                index + 1
              )}
            </span>
            <div className="row-copy">
              <h2>
                <Link
                  to={"/tasks/" + encodeURIComponent(task.id)}
                  state={{ learningReturn: pathname }}
                >
                  {task.title}
                </Link>
              </h2>
              <ExerciseSummary key={task.id} task={task} />
            </div>
            <div className="row-actions">
              <PlanActions task={task} controls={controls} />
              <Link
                to={"/practice/" + encodeURIComponent(task.id)}
                state={{ learningReturn: pathname }}
                aria-label={t("plan.exercise") + " — " + task.title}
                className="studio-secondary"
              >
                {t("plan.exercise")}
              </Link>
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}
