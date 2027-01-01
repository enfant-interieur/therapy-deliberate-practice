import { useActivity } from "../../progress/activity";
import { useEffect, useRef, useState } from "react";
import type { Task } from "@deliberate/shared";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useAccessibleDialog } from "../../hooks/useAccessibleDialog";
import { TherapyIcon } from "../quoti/TherapyIcon";
import { firstExercise } from "../../utils/firstExercise";
import "./GuidedSample.css";

export function GuidedSample({
  tasks,
  libraryReturnTo,
}: {
  tasks: Task[];
  libraryReturnTo: string;
}) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const best = firstExercise(tasks, i18n.resolvedLanguage ?? i18n.language);
  return (
    <>
      <button
        className="qt-sample-link"
        aria-label={t("sample.open")}
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <TherapyIcon name="sample" size={23} />
        <span className="qt-wide-label">{t("sample.open")}</span>
        <span className="qt-short-label">{t("quoti.sampleShort")}</span>
      </button>
      {open && (
        <Rehearsal
          task={best}
          libraryReturnTo={libraryReturnTo}
          close={() => setOpen(false)}
        />
      )}
    </>
  );
}

function Rehearsal({
  task,
  libraryReturnTo,
  close,
}: {
  task: ReturnType<typeof firstExercise>;
  libraryReturnTo: string;
  close: () => void;
}) {
  const { t } = useTranslation();
  const { dialogRef, titleId } = useAccessibleDialog<HTMLDialogElement>(
    true,
    close,
  );
  const earn = useActivity();
  const [answer, choose] = useState<number>();
  const [draft, setDraft] = useState("");
  const feedback = useRef<HTMLHeadingElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, [dialogRef]);
  useEffect(() => {
    if (answer) feedback.current?.focus();
  }, [answer]);
  return (
    <dialog
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="guided-sample"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header>
        <span className="studio-eyebrow">{t("sample.kicker")}</span>
        <button type="button" aria-label={t("sample.close")} onClick={close}>
          <svg
            width="20"
            height="20"
            aria-hidden="true"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
          >
            <path d="m4 4 12 12M4 16 16 4" />
          </svg>
        </button>
      </header>
      <h2
        className="studio-heading"
        id={titleId}
        tabIndex={-1}
        data-dialog-autofocus=""
      >
        {t("sample.title")}
      </h2>
      <p>{t("sample.privacy")}</p>
      <figure>
        <figcaption>{t("sample.patient")}</figcaption>
        <blockquote>{t("sample.cue")}</blockquote>
      </figure>
      {!answer ? (
        <fieldset>
          <legend>{t("sample.pick")}</legend>
          {[1, 2, 3].map((n) => (
            <button
              type="button"
              key={n}
              ref={n === 1 ? first : undefined}
              onClick={() => { choose(n); earn("reply"); }}
            >
              <span aria-hidden="true">{n}</span>
              {t("sample.reply" + n)}
            </button>
          ))}
        </fieldset>
      ) : (
        <>
          <p className="sample-selection">{t("sample.reply" + answer)}</p>
          <h3 tabIndex={-1} ref={feedback}>
            {t("sample.notice")}
          </h3>
          <p>{t("sample.point" + answer)}</p>
          <label htmlFor="sample-draft">{t("sample.reflect")}</label>
          <textarea
            id="sample-draft"
            rows={3}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            maxLength={1500}
            placeholder={t("sample.hint")}
          />
          <details>
            <summary>{t("sample.example")}</summary>
            <blockquote>{t("sample.model")}</blockquote>
          </details>
          <p>{t("sample.illustration")}</p>
          <footer>
            <button
              className="studio-secondary"
              type="button"
              onClick={() => {
                choose(undefined);
                requestAnimationFrame(() => first.current?.focus());
              }}
            >
              {t("sample.again")}
            </button>
            {task ? (
              <Link
                className="studio-primary"
                to={"/practice/" + encodeURIComponent(task.id)}
                state={{ libraryReturnTo }}
              >
                {t("sample.begin")}
              </Link>
            ) : (
              <button
                type="button"
                className="studio-primary"
                onClick={() => {
                  close();
                  requestAnimationFrame(() =>
                    document
                      .querySelector<HTMLInputElement>('input[type="search"]')
                      ?.focus(),
                  );
                }}
              >
                {t("sample.browse")}
              </button>
            )}
          </footer>
        </>
      )}
    </dialog>
  );
}
