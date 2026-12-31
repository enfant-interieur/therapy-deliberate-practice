import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { Task } from "@deliberate/shared";
import { useAppSelector } from "../../store/hooks";
import { useGetPracticeResumeQuery } from "../../store/api";
import { Icon } from "../quoti/Icon";
import { firstExercise } from "../../utils/firstExercise";
import "./PracticeStart.css";

export function PracticeStart({
  tasks,
  browsing,
  libraryReturnTo,
}: {
  tasks: Task[];
  browsing: boolean;
  libraryReturnTo: string;
}) {
  const { t, i18n } = useTranslation();
  const { userId, isAuthenticated, authChecked } = useAppSelector(
    (state) => state.auth,
  );
  const signedIn = Boolean(isAuthenticated && authChecked && userId);
  const { currentData: resume, isFetching } = useGetPracticeResumeQuery(
    userId ?? "",
    {
      skip: !signedIn || !browsing,
      refetchOnMountOrArgChange: true,
    },
  );
  const language = i18n.resolvedLanguage ?? i18n.language;
  const suggestion = browsing ? firstExercise(tasks, language) : undefined;
  const last = signedIn && browsing && resume?.session_id ? resume : null;
  const id = last?.task_id ?? suggestion?.id;
  const title = last?.title ?? suggestion?.title;
  const show = Boolean(authChecked && !isFetching && id && title);
  const practicePath =
    "/practice/" +
    encodeURIComponent(id ?? "") +
    (last ? "?session=" + encodeURIComponent(last.session_id) : "");

  if (!show) return null;
  return (
    <section
      aria-label={t(last ? "firstPractice.resume" : "firstPractice.suggested")}
      className={
        last
          ? "practice-start-content practice-resume"
          : "practice-start-content"
      }
    >
      <img
        loading="lazy"
        alt=""
        width="116"
        height="89"
        src={last ? "/quoti/art/bridge.webp" : "/quoti/art/compass.webp"}
      />
      <div className="practice-start-text">
        <p className="studio-eyebrow">
          {t(last ? "firstPractice.resume" : "firstPractice.suggested")}
        </p>
        <h2 className="studio-heading">{title}</h2>
        <p>
          {last
            ? t("firstPractice.resumeReason")
            : t("firstPractice.reason", {
                difficulty: suggestion?.base_difficulty,
              })}
        </p>
      </div>
      <div className="practice-start-actions">
        <Link
          className="studio-primary"
          to={practicePath}
          state={{ libraryReturnTo }}
        >
          {t(last ? "firstPractice.continue" : "firstPractice.begin")}
          <Icon name="arrow" size={18} />
        </Link>
        <Link
          className="practice-start-details"
          to={"/tasks/" + encodeURIComponent(id ?? "")}
          state={{ libraryReturnTo }}
        >
          {t("firstPractice.preview")}
        </Link>
      </div>
    </section>
  );
}
