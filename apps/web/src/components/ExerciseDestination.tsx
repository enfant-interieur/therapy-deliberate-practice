import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useGetTaskQuery } from "../store/api";
import { practiceTaskId } from "../utils/exerciseDestination";
import "./ExerciseDestination.css";

export function ExerciseDestination({
  destination,
  inDialog = false,
}: {
  destination: string;
  inDialog?: boolean;
}) {
  const { t } = useTranslation();
  const id = practiceTaskId(destination);
  const { currentData: task, isError } = useGetTaskQuery(
    { id: id ?? "" },
    { skip: !id },
  );
  if (!id) return null;
  const title = task?.id === id && task.is_published && task.title;
  if (inDialog && !title) return null;

  return (
    <div className="exercise-destination">
      <svg
        viewBox="0 0 24 24"
        width="21"
        height="21"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-4-6 4Z" />
      </svg>
      <div>
        <span>{t("firstPractice.chosen")}</span>
        {title ? (
          inDialog ? (
            <strong>{title}</strong>
          ) : (
            <Link
              to={"/tasks/" + id}
              aria-label={t("firstPractice.details", { title })}
            >
              {title}
            </Link>
          )
        ) : isError || task ? (
          <Link to="/">{t("firstPractice.catalogue")}</Link>
        ) : (
          <strong>{t("practice.loadingExercise")}</strong>
        )}
      </div>
    </div>
  );
}

export function AccountProgress({ step }: { step: 0 | 1 | 2 }) {
  const { t } = useTranslation();
  return (
    <ol className="account-progress" aria-label={t("firstPractice.steps")}>
      {(["account", "email", "signIn"] as const).map((key, i) => (
        <li
          key={key}
          aria-current={step === i ? "step" : undefined}
          className={i < step ? "done" : undefined}
        >
          <span aria-hidden="true">{i < step ? "✓" : i + 1}</span>
          {t("firstPractice." + key)}
        </li>
      ))}
    </ol>
  );
}
