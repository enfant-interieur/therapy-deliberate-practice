import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import type { Task } from "@deliberate/shared";
import type { PlanControls, PlanList } from "../../practice/usePlan";
import { Icon } from "./Icon";
import "./PlanActions.css";

type RowTask = Pick<Task, "id" | "title">;
export function PlanActions({
  controls,
  task,
  lists = ["saved", "queue"],
}: {
  controls: PlanControls;
  task: RowTask;
  lists?: PlanList[];
}) {
  const { t } = useTranslation();
  const { authChecked, owner, plan, toggle, pending } = controls;
  if (!authChecked) return null;
  if (!owner) {
    const next = "/tasks/" + encodeURIComponent(task.id);
    const label = t("plan.loginSave", { title: task.title });
    return (
      <Link
        className="qt-icon-button qt-login-save"
        aria-label={label}
        title={label}
        to={"/login?returnTo=" + encodeURIComponent(next)}
      >
        <Icon name="bookmark" size={18} />
      </Link>
    );
  }
  return (
    <div className="plan-actions">
      {lists.map((list) => {
        const active = plan?.[list].includes(task.id);
        const label = t(active ? "plan.remove." + list : "plan.add." + list, {
          title: task.title,
        });
        return (
          <button
            type="button"
            key={list}
            disabled={!plan || pending}
            aria-label={label}
            aria-pressed={Boolean(active)}
            className="qt-icon-button"
            title={label}
            onClick={() => void toggle(list, task.id)}
          >
            <Icon
              name={list === "saved" ? "bookmark" : active ? "minus" : "queue"}
              filled={list === "saved" && active}
              size={18}
            />
          </button>
        );
      })}
    </div>
  );
}

export function PlanNotice({ controls }: { controls: PlanControls }) {
  const { t } = useTranslation();
  if (!controls.problem) return null;
  return (
    <div className="qt-notice" role="alert">
      <p>{t(controls.problem)}</p>
      <button
        type="button"
        className="studio-secondary"
        onClick={controls.refresh}
        disabled={controls.pending}
      >
        {t("plan.reload")}
      </button>
    </div>
  );
}
