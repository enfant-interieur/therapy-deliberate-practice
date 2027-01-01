import { useActivity, useVisit } from "../../progress/activity";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  useGetAttemptFeedbackQuery,
  useStartSessionMutation,
  type AttemptFeedback,
  type AttemptSummary,
} from "../../store/api";
import { useAppSelector } from "../../store/hooks";
import { Icon } from "../../components/quoti/Icon";
import { formatDateTime } from "../../utils/scoreFormatters";
import { chronological, compatible, comparisons } from "./comparisons";

export function AttemptReview({
  attempt,
  attempts,
}: {
  attempt: AttemptSummary;
  attempts: AttemptSummary[];
}) {
  const { t, i18n } = useTranslation();
  const owner = useAppSelector((state) => state.auth.userId);
  const options = comparisons(attempt, attempts);
  const [selected, select] = useState(options[0]?.id);
  const other = options.find((item) => item.id === selected);
  const primary = useGetAttemptFeedbackQuery(
    { owner: owner ?? "", id: attempt.id },
    { skip: !owner },
  );
  const comparison = useGetAttemptFeedbackQuery(
    { owner: owner ?? "", id: other?.id ?? "" },
    { skip: !other || !owner },
  );
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus();
  }, []);
  const canCompare = Boolean(other && compatible(attempt, other));
  const ordered = other ? [attempt, other].sort(chronological) : [attempt];
  const score = (value: number) =>
    value.toLocaleString(i18n.language, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
  const date = (item: AttemptSummary) =>
    formatDateTime(Date.parse(item.completed_at), i18n.language);
  const selectedData = primary.currentData;
  const fail = primary.isError || Boolean(other && comparison.isError);
  const loading = primary.isFetching || Boolean(other && comparison.isFetching);
  const isReady =
    selectedData?.taskId === attempt.task_id &&
    selectedData.id === attempt.id &&
    selectedData.exampleId === attempt.example_id &&
    !primary.isError;
  const peer =
    other &&
    comparison.currentData?.id === other.id &&
    comparison.currentData.taskId === attempt.task_id &&
    comparison.currentData.exampleId === other.example_id &&
    !comparison.isError
      ? comparison.currentData
      : undefined;
  useVisit("feedback", isReady ? selectedData?.id : undefined);
  useVisit("compare", isReady && canCompare ? peer?.id : undefined);
  return (
    <section className="attempt-review">
      <h3 tabIndex={-1} ref={title}>
        {t("review.title")}
      </h3>
      {options.length ? (
        <label>
          {t("review.compare")}
          <select
            value={other?.id ?? ""}
            onChange={(e) => select(e.target.value)}
          >
            <option value="">{t("review.only")}</option>
            {options.map((entry, index) => (
              <option key={entry.id} value={entry.id}>
                {t(
                  entry.example_id === attempt.example_id
                    ? "review.sameOption"
                    : "review.otherOption",
                  {
                    index: index + 1,
                    date: date(entry),
                    score: score(entry.overall_score),
                  },
                )}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p>{t("review.first")}</p>
      )}
      {other && !canCompare && (
        <p className="studio-guidance">{t("review.separate")}</p>
      )}
      <div className="review-scores">
        {ordered.map((item, index) => (
          <div key={item.id}>
            <p className="studio-eyebrow">
              {t(
                !other
                  ? "review.this"
                  : index
                    ? "review.later"
                    : "review.earlier",
              )}
            </p>
            <strong>
              {t("review.score", { score: score(item.overall_score) })}
            </strong>
            <small>
              {date(item)} ·{" "}
              {t("history.exampleDifficulty", {
                difficulty: item.example_difficulty,
              })}
            </small>
            <small>
              {t(
                item.score_trust === "cloud_trusted"
                  ? "review.cloud"
                  : "history.localUnverified",
              )}
            </small>
          </div>
        ))}
      </div>
      {loading && <p role="status">{t("review.loading")}</p>}
      {fail && (
        <div className="qt-notice" role="alert">
          <p>{t("review.unavailable")}</p>
          <button
            className="studio-secondary"
            disabled={loading}
            onClick={() => {
              if (primary.isError) void primary.refetch();
              if (other && comparison.isError) void comparison.refetch();
            }}
          >
            {t("history.retry")}
          </button>
        </div>
      )}
      {isReady && (
        <>
          <div className="criterion-list">
            {!selectedData.criteria.length && <p>{t("review.noCriteria")}</p>}
            {selectedData.criteria.map((criterion) => {
              const match = peer?.criteria.find(
                (item) => item.id === criterion.id,
              );
              const entries = ordered.map((item) =>
                item.id === attempt.id ? criterion : match,
              );
              const start = entries[0]?.score,
                end = entries[1]?.score;
              const delta =
                canCompare && start !== undefined && end !== undefined
                  ? end - start
                  : null;
              return (
                <details key={criterion.id}>
                  <summary>
                    <span>{criterion.label}</span>
                    <span className="criterion-values">
                      {entries.map((entry, index) => (
                        <span key={ordered[index].id}>
                          {index === 1 && <Icon name="arrow" size={14} />}
                          <span className="sr-only">
                            {t(
                              !other
                                ? "review.this"
                                : index
                                  ? "review.later"
                                  : "review.earlier",
                            )}{" "}
                          </span>
                          {entry ? score(entry.score) : "—"}
                        </span>
                      ))}
                    </span>
                    {delta !== null && (
                      <span className="criterion-delta">
                        {t("review.change", {
                          change: delta.toLocaleString(i18n.language, {
                            signDisplay: "exceptZero",
                            minimumFractionDigits: 1,
                            maximumFractionDigits: 1,
                          }),
                        })}
                      </span>
                    )}
                    <Icon name="chevron" size={16} />
                  </summary>
                  {entries.map((entry, index) => (
                    <p key={ordered[index].id}>
                      <strong>
                        {t(
                          !other
                            ? "review.this"
                            : index
                              ? "review.later"
                              : "review.earlier",
                        )}
                      </strong>{" "}
                      {entry?.rationale ?? t("review.noRating")}
                    </p>
                  ))}
                </details>
              );
            })}
          </div>
          <RepeatPrompt feedback={selectedData} />
        </>
      )}
    </section>
  );
}

function RepeatPrompt({ feedback }: { feedback: AttemptFeedback }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const earn = useActivity();
  const [start, state] = useStartSessionMutation();
  const suggested = [...feedback.criteria].sort((a, b) => a.score - b.score)[0]
    ?.id;
  const [focus, setFocus] = useState(suggested ?? "");
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const pending = useRef(false);
  async function retry() {
    if (pending.current) return;
    pending.current = true;
    try {
      const result = await start({
        mode: "single_task",
        task_id: feedback.taskId,
        item_count: 1,
        retry_attempt_id: feedback.id,
      }).unwrap();
      earn("retry");
      if (alive.current)
        navigate(
          "/practice/" +
            encodeURIComponent(feedback.taskId) +
            "?session=" +
            encodeURIComponent(result.session_id),
          {
            state: {
              learningReturn: "/history",
              retry: { session: result.session_id, criterion: focus },
            },
          },
        );
    } catch {
      // The mutation reports the failure without replacing the selected focus.
    } finally {
      pending.current = false;
    }
  }
  return (
    <div className="repeat-prompt">
      {feedback.criteria.length > 0 && (
        <label>
          {t("review.focus")}
          <select
            value={focus}
            onChange={(event) => setFocus(event.target.value)}
            disabled={state.isLoading}
          >
            <option value="">{t("rehearse.noTarget")}</option>
            {feedback.criteria.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <button
        type="button"
        className="studio-primary"
        disabled={state.isLoading}
        onClick={() => void retry()}
      >
        <Icon name="retry" size={16} />
        {t("review.retry")}
      </button>
      <p>{t("review.retryNote")}</p>
      {state.isError && (
        <p className="text-rose-200" role="alert">
          {t("review.failed")}
        </p>
      )}
    </div>
  );
}
