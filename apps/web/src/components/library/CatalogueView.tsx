import { useId, useState, type Ref } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { Task } from "@deliberate/shared";
import { withLocalStorage } from "../../utils/optionalStorage";
import { artFor } from "../../practice/catalogue";
import type { PlanControls } from "../../practice/usePlan";
import { Icon } from "../quoti/Icon";
import { PlanActions } from "../quoti/PlanActions";
import { ExerciseSummary } from "../quoti/ExerciseSummary";
import "./CatalogueView.css";

const preference = "quoti.therapy.catalogueView";
type View = "list" | "cards";

export function useCatalogueView() {
  const [view, setView] = useState<View>(() =>
    withLocalStorage((s) => s.getItem(preference)) === "cards"
      ? "cards"
      : "list",
  );
  function choose(next: View) {
    setView(next);
    withLocalStorage((s) => s.setItem(preference, next));
  }
  return { view, choose };
}

export function CatalogueView({
  view,
  choose,
}: ReturnType<typeof useCatalogueView>) {
  const { t } = useTranslation();
  return (
    <div
      className="catalogue-view"
      role="group"
      aria-label={t("library.layout")}
    >
      {(["list", "cards"] as const).map((mode) => (
        <button
          type="button"
          key={mode}
          aria-pressed={mode === view}
          aria-controls="exercise-results"
          onClick={() => choose(mode)}
        >
          <Icon name={mode} size={17} />
          {t("library." + mode)}
        </button>
      ))}
    </div>
  );
}

export function ExerciseResult({
  task,
  controls,
  libraryReturnTo,
  view,
  returnRef,
}: {
  task: Task;
  controls: PlanControls;
  libraryReturnTo: string;
  view: View;
  returnRef?: Ref<HTMLAnchorElement>;
}) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const controlsId = useId();
  const list = view === "list";
  const detail = {
    to: "/tasks/" + encodeURIComponent(task.id),
    state: { libraryReturnTo, fromCatalogue: true },
    ref: returnRef,
    "aria-label": t("library.viewDetails") + " — " + task.title,
  };
  const heading = (
    <>
      <img
        alt=""
        loading="lazy"
        width="80"
        height="80"
        src={"/quoti/art/" + artFor(task) + ".webp"}
      />
      <div>
        <p className="studio-eyebrow">
          {[
            task.skill_domain,
            task.language?.toUpperCase(),
            list &&
              t("library.difficulty", { difficulty: task.base_difficulty }),
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <h3 lang={task.language ?? undefined}>{task.title}</h3>
      </div>
    </>
  );
  return (
    <article
      className={
        list
          ? "studio-task catalogue-row"
          : "studio-card studio-task min-w-0 p-5 sm:p-7"
      }
    >
      {list ? (
        <Link className="qt-task-head" {...detail}>
          {heading}
        </Link>
      ) : (
        <div className="qt-task-head">{heading}</div>
      )}
      {!list && <ExerciseSummary task={task} withTags />}
      <div
        className={
          list
            ? "catalogue-actions"
            : "studio-task-actions flex flex-wrap gap-3"
        }
      >
        {list ? (
          (task.description || task.tags.length > 0) && (
            <button
              type="button"
              className="qt-read-more"
              aria-expanded={expanded}
              aria-controls={controlsId}
              onClick={() => setExpanded(!expanded)}
            >
              {t(expanded ? "quoti.less" : "quoti.more")}
              <span className="sr-only"> — {task.title}</span>
              <Icon name="chevron" size={14} />
            </button>
          )
        ) : (
          <Link {...detail} className="studio-secondary">
            {t("library.viewDetails")}
          </Link>
        )}
        <Link
          to={"/practice/" + encodeURIComponent(task.id)}
          state={{ libraryReturnTo }}
          className={list ? "catalogue-practice" : "studio-primary"}
          aria-label={t("library.startPractice") + " — " + task.title}
        >
          {t(list ? "library.practiceShort" : "library.startPractice")}
          {list && <Icon name="arrow" size={16} />}
        </Link>
        <PlanActions task={task} controls={controls} />
      </div>
      {list && (
        <div id={controlsId} hidden={!expanded} className="catalogue-note">
          {expanded && (
            <>
              <p
                lang={task.language ?? undefined}
                className="qt-task-description"
              >
                {task.description}
              </p>
              {task.tags.length > 0 && (
                <div className="qt-task-tags">
                  {task.tags.map((tag) => (
                    <span key={tag}>{tag}</span>
                  ))}
                </div>
              )}
              <Link to={detail.to} state={detail.state}>
                {t("library.viewDetails")} <Icon name="arrow" size={16} />
              </Link>
            </>
          )}
        </div>
      )}
    </article>
  );
}
