import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { GOAL_LIMIT, type Task } from "@deliberate/shared";
import { Icon } from "../../components/quoti/Icon";
import { PlanActions } from "../../components/quoti/PlanActions";
import { artFor } from "../../practice/catalogue";
import {
  dayMs,
  mondayOf,
  reviewSchedule,
  weekProgress,
  type PracticeResult,
} from "../../practice/schedule";
import type { PlanControls } from "../../practice/usePlan";

type Props = {
  tasks: Task[];
  controls: PlanControls;
  attempts?: PracticeResult[];
  day: number;
  today: ReactNode;
};
export function PracticePlanPage({
  controls,
  attempts,
  tasks,
  day,
  today,
}: Props) {
  const { t, i18n } = useTranslation();
  const { owner, plan } = controls;
  if (!owner)
    return (
      <>
        <header className="guest-plan">
          <img width="625" height="625" src="/quoti/art/origami.webp" alt="" />
          <div>
            <p className="studio-eyebrow">{t("quoti.plan")}</p>
            <h1>{t("plan.guestTitle")}</h1>
            <p>{t("plan.guestText")}</p>
            <div className="learning-actions">
              <Link to="/login?returnTo=%2Fplan" className="studio-primary">
                {t("plan.signIn")}
                <Icon name="arrow" size={17} />
              </Link>
              <Link to="/paths" className="qt-text-link">
                {t("quoti.paths")}
              </Link>
            </div>
          </div>
        </header>
        {today}
      </>
    );
  const online = new Map(tasks.map((task) => [task.id, task]));
  const list = (ids: string[]) => ids.flatMap((id) => online.get(id) ?? []);
  const queue = plan && list(plan.queue),
    saved = plan && list(plan.saved);
  const schedule = attempts && reviewSchedule(tasks, attempts, day);
  const due = schedule?.filter((entry) => entry.due <= day).length;
  const dateFormat = new Intl.DateTimeFormat(i18n.language, {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
  });
  return (
    <>
      <header className="learning-intro">
        <h1>{t("quoti.plan")}</h1>
        <p>{t("plan.subtitle")}</p>
        <nav className="plan-nav" aria-label={t("quoti.plan")}>
          {queue && (
            <a href="#queue">
              {t("plan.queue")}
              <span>{queue.length}</span>
            </a>
          )}
          {schedule && (
            <a href="#review">
              {t("plan.reviews")}
              <span>{t("plan.dueCount", { count: due })}</span>
            </a>
          )}
          {saved && (
            <a href="#saved">
              {t("plan.saved")}
              <span>{saved.length}</span>
            </a>
          )}
          <Link to="/history">
            {t("plan.history")}
            <Icon name="arrow" size={18} />
          </Link>
        </nav>
      </header>
      <div className="plan-overview">
        {attempts && plan && (
          <Week key={owner} day={day} attempts={attempts} controls={controls} />
        )}
        {today}
      </div>
      {queue && (
        <section id="queue">
          <div className="plan-heading">
            <div>
              <h2>{t("plan.queue")}</h2>
              <p>{t("plan.queueNote")}</p>
            </div>
            {queue.length > 0 && (
              <Link
                className="studio-primary"
                to={"/practice/" + encodeURIComponent(queue[0].id)}
                state={{ learningReturn: "/plan#queue" }}
              >
                {t("plan.first")}
                <Icon name="arrow" size={18} />
              </Link>
            )}
          </div>
          {queue.length === 0 ? (
            <EmptyList message="plan.emptyQueue" />
          ) : (
            <ol className="plan-rows">
              {queue.map((task, index) => (
                <PlanRow
                  key={task.id}
                  task={task}
                  controls={controls}
                  section="queue"
                  index={index}
                  count={queue.length}
                />
              ))}
            </ol>
          )}
        </section>
      )}
      {schedule && (
        <section id="review">
          <div className="plan-heading">
            <h2>{t("plan.reviews")}</h2>
            <Link to="/history" className="qt-text-link">
              {t("appShell.nav.history")}
              <Icon name="arrow" size={17} />
            </Link>
          </div>
          <details className="schedule-note">
            <summary>{t("plan.how")}</summary>
            <p>{t("plan.howNote")}</p>
          </details>
          {!schedule.length ? (
            <EmptyList message="plan.emptyReviews" />
          ) : (
            <ol className="plan-rows">
              {schedule.map(({ task, due: reviewDay }) => (
                <PlanRow
                  key={task.id}
                  task={task}
                  controls={controls}
                  section="review"
                  note={
                    reviewDay <= day
                      ? t("plan.due")
                      : t("plan.later", {
                          date: dateFormat.format(new Date(reviewDay * dayMs)),
                        })
                  }
                />
              ))}
            </ol>
          )}
        </section>
      )}
      {saved && (
        <section id="saved">
          <div className="plan-heading">
            <h2>{t("plan.saved")}</h2>
            <Link className="qt-text-link" to="/">
              {t("quoti.browse")}
              <Icon name="arrow" size={17} />
            </Link>
          </div>
          {!saved.length ? (
            <EmptyList message="plan.emptySaved" />
          ) : (
            <ul className="plan-rows">
              {saved.map((task) => (
                <PlanRow
                  key={task.id}
                  task={task}
                  controls={controls}
                  section="saved"
                />
              ))}
            </ul>
          )}
        </section>
      )}
      <footer className="studio-guidance">{t("plan.private")}</footer>
    </>
  );
}

function EmptyList({ message }: { message: string }) {
  const { t } = useTranslation();
  return (
    <div className="empty-plan">
      <p>{t(message)}</p>
      <Link to="/" className="qt-text-link">
        {t("quoti.browse")}
        <Icon name="arrow" size={16} />
      </Link>
    </div>
  );
}

function PlanRow({
  task,
  controls,
  section,
  index = 0,
  count = 0,
  note,
}: {
  task: Task;
  controls: PlanControls;
  section: "review" | "saved" | "queue";
  index?: number;
  count?: number;
  note?: string;
}) {
  const { t } = useTranslation();
  const state = { learningReturn: "/plan#" + section };
  return (
    <li className="plan-row">
      <img
        width="72"
        height="65"
        src={"/quoti/art/" + artFor(task) + ".webp"}
        alt=""
        loading="lazy"
      />
      <div className="row-copy">
        <p className="studio-eyebrow">
          {note ?? task.skill_domain} · {task.language.toUpperCase()}
        </p>
        <h3>
          <Link to={"/tasks/" + encodeURIComponent(task.id)} state={state}>
            {task.title}
          </Link>
        </h3>
      </div>
      <div className="row-actions">
        {section === "queue" && (
          <>
            <button
              type="button"
              disabled={controls.pending || index === 0}
              className="qt-icon-button"
              aria-label={t("plan.moveUp", { title: task.title })}
              onClick={() => void controls.move(task.id, -1)}
            >
              <Icon name="up" size={17} />
            </button>
            <button
              type="button"
              disabled={controls.pending || index === count - 1}
              className="qt-icon-button"
              aria-label={t("plan.moveDown", { title: task.title })}
              onClick={() => void controls.move(task.id, 1)}
            >
              <Icon name="down" size={17} />
            </button>
          </>
        )}
        <PlanActions
          task={task}
          controls={controls}
          lists={section === "queue" ? ["queue"] : undefined}
        />
        <Link
          to={"/practice/" + encodeURIComponent(task.id)}
          state={state}
          className="studio-secondary"
          aria-label={t("plan.exercise") + " — " + task.title}
        >
          {t("plan.exercise")}
        </Link>
      </div>
    </li>
  );
}

function Week({
  attempts,
  day,
  controls,
}: {
  attempts: PracticeResult[];
  day: number;
  controls: PlanControls;
}) {
  const { t, i18n } = useTranslation();
  const [editing, setEditing] = useState(false);
  const { count, activeDays } = weekProgress(attempts, day);
  const goal = controls.plan?.weeklyGoal;
  const monday = mondayOf(day);
  const format = new Intl.DateTimeFormat(i18n.language, {
    weekday: "short",
    timeZone: "UTC",
  });
  const accessible = new Intl.DateTimeFormat(i18n.language, {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  async function save(weeklyGoal: number | null) {
    if (await controls.change({ weeklyGoal })) setEditing(false);
  }
  return (
    <section className="week-card">
      <header>
        <div>
          <p className="studio-eyebrow">{t("plan.week")}</p>
          <h2>
            {goal
              ? t("plan.scheduled", { count, goal })
              : t("plan.done", { count })}
          </h2>
        </div>
        <div className="week-symbol" aria-hidden="true">
          {goal && (
            <svg viewBox="0 0 48 48" fill="none" strokeWidth="3.5">
              <circle cx="24" cy="24" r="21" stroke="var(--studio-line)" />
              {count > 0 && (
                <circle
                  cx="24"
                  cy="24"
                  r="21"
                  pathLength="100"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeDasharray={`${Math.min(100, (100 * count) / goal)} 100`}
                  transform="rotate(-90 24 24)"
                />
              )}
            </svg>
          )}
          <img src="/quoti/listener.webp" width="48" height="48" alt="" />
        </div>
      </header>
      {goal && (
        <progress
          className="week-progress"
          aria-label={t("plan.goal")}
          value={Math.min(count, goal)}
          max={goal}
        />
      )}
      {goal && count >= goal && (
        <p className="goal-reached">
          <Icon name="check" size={16} />
          {t("plan.goalReached")}
        </p>
      )}
      <ul aria-label={t("plan.days")}>
        {Array.from({ length: 7 }, (_, i) => {
          const value = monday + i;
          const date = new Date(value * dayMs);
          const active = activeDays.has(value);
          return (
            <li
              key={value}
              data-active={active}
              aria-current={value === day ? "date" : undefined}
            >
              <span className="sr-only">
                {t(active ? "plan.dayDone" : "plan.dayBlank", {
                  day: accessible.format(date),
                })}
              </span>
              <span aria-hidden="true">{format.format(date)}</span>
              <span aria-hidden="true">
                {active ? <Icon name="check" size={16} /> : date.getUTCDate()}
              </span>
            </li>
          );
        })}
      </ul>
      {editing ? (
        <form
          className="goal-form"
          onSubmit={(e) => {
            e.preventDefault();
            void save(Number(new FormData(e.currentTarget).get("goal")));
          }}
        >
          <label>
            {t("plan.target")}
            <input
              required
              name="goal"
              type="number"
              min="1"
              max={GOAL_LIMIT}
              step="1"
              defaultValue={goal ?? 3}
            />
          </label>
          <div>
            <button
              disabled={controls.pending}
              className="studio-primary"
              type="submit"
            >
              {t("plan.save")}
            </button>
            <button
              className="qt-text-link"
              type="button"
              onClick={() => setEditing(false)}
            >
              {t("plan.cancel")}
            </button>
            {goal && (
              <button
                type="button"
                disabled={controls.pending}
                className="qt-text-link"
                onClick={() => void save(null)}
              >
                {t("plan.clear")}
              </button>
            )}
          </div>
        </form>
      ) : (
        <button
          type="button"
          className="qt-text-link"
          onClick={() => setEditing(true)}
        >
          {t(goal ? "plan.edit" : "plan.set")}{" "}
          <Icon name={goal ? "arrow" : "plus"} size={16} />
        </button>
      )}
      <small>{t("plan.goalDetail")}</small>
    </section>
  );
}
