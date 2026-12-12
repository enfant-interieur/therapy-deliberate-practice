import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { Task } from "@deliberate/shared";
import { useAppSelector } from "../../store/hooks";
import { useGetPracticeResumeQuery } from "../../store/api";
import { StudioArtwork } from "../StudioArtwork";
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

  return (
    <div className="practice-start">
      <StudioArtwork scene="shelter" priority className="studio-library-art" />
      {show && (
        <section
          aria-label={t(
            last ? "firstPractice.resume" : "firstPractice.suggested",
          )}
          className="practice-start-content"
        >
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
          <div>
            <Link
              className="studio-primary"
              to={practicePath}
              state={{ libraryReturnTo }}
            >
              {t(last ? "firstPractice.continue" : "firstPractice.begin")}
              <svg
                aria-hidden="true"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M4 12h16m-6-6 6 6-6 6" />
              </svg>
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
      )}
    </div>
  );
}
