import { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useGetTasksQuery } from "../store/api";
import {
  registrationChoices,
  type RegistrationLanguage,
  type Starter,
} from "../utils/registration";
import "./RegistrationExercise.css";

export function RegistrationExercise({
  language,
  choice,
  choose,
  disabled,
}: {
  language: RegistrationLanguage;
  choice: Starter | undefined;
  choose: (exercise: Starter | undefined) => void;
  disabled: boolean;
}) {
  const { t: copy } = useTranslation("registration");
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useId();
  const { currentData, isError, isFetching, refetch } = useGetTasksQuery(
    { published: 1, language, sort: "difficulty_asc", limit: 3 },
    { skip: !open },
  );
  const options = registrationChoices(currentData, language);

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  const select = (exercise?: Starter) => {
    if (disabled) return;
    choose(exercise);
    close();
  };

  return (
    <div
      className="registration-exercise"
      onKeyDown={(event) => {
        if (open && event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}
    >
      <button
        className="registration-choice"
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls={panel}
        disabled={disabled}
        onClick={() => setOpen(!open)}
      >
        <svg
          viewBox="0 0 24 24"
          width="22"
          height="22"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M6 3.5h12a1 1 0 0 1 1 1V21l-7-4-7 4V4.5a1 1 0 0 1 1-1Z" />
          {choice ? <path d="m9 10 2 2 4-4" /> : <path d="M9 10h6m-3-3v6" />}
        </svg>
        <span>
          <small>{copy(choice ? "chosen" : "optional")}</small>
          {choice ? (
            <>
              <span className="sr-only">{copy("change")} </span>
              {choice.title}
            </>
          ) : (
            copy("choose")
          )}
        </span>
        <svg
          viewBox="0 0 20 20"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d={open ? "m5 12 5-5 5 5" : "m5 8 5 5 5-5"} />
        </svg>
      </button>
      <div hidden={!open} id={panel} className="registration-options">
        {open && (
          <>
            {isFetching ? (
              <p role="status">{copy("loading")}</p>
            ) : isError ? (
              <>
                <p role="status">{copy("error")}</p>
                <button
                  type="button"
                  className="auth-link"
                  disabled={disabled}
                  onClick={() => {
                    trigger.current?.focus();
                    void refetch();
                  }}
                >
                  {copy("retry")}
                </button>
              </>
            ) : options.length ? (
              <>
                <p>{copy("after")}</p>
                {options.map((exercise) => (
                  <button
                    type="button"
                    key={exercise.id}
                    className="registration-option"
                    disabled={disabled}
                    aria-pressed={choice?.id === exercise.id}
                    onClick={() => select(exercise)}
                  >
                    <span>{exercise.title}</span>
                    <small>
                      {copy("level", { level: exercise.base_difficulty })}
                    </small>
                    {choice?.id === exercise.id && (
                      <span aria-hidden="true">✓</span>
                    )}
                  </button>
                ))}
              </>
            ) : (
              <p role="status">{copy("empty")}</p>
            )}
            <button
              type="button"
              disabled={disabled}
              className="auth-link"
              onClick={() => select()}
            >
              {copy("later")}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
