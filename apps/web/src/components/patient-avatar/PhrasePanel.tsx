import { useTranslation } from "react-i18next";
import type { Phrase } from "./phraseTiming";

export function PhrasePanel({
  id,
  phrases,
  position,
  language,
  play,
  estimated,
  disabled,
}: {
  id: string;
  phrases: Phrase[];
  position: number;
  language: string;
  play: (phrase: Phrase) => void;
  estimated: boolean;
  disabled: boolean;
}) {
  const { t } = useTranslation("listening");
  const index = phrases.findIndex((p) => p.end > position);
  const current = index < 0 ? phrases.length - 1 : index;
  const number = t("playPhrase", {
    current: current + 1,
    total: phrases.length,
  });

  return (
    <div
      className="patient-phrases"
      id={id}
      role="group"
      aria-label={t("phrases")}
    >
      <button
        type="button"
        disabled={disabled || current === 0}
        onClick={() => play(phrases[current - 1])}
        aria-label={t("previous")}
        title={t("previous")}
      >
        <svg
          viewBox="0 0 24 24"
          width="18"
          height="18"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m15 5-7 7 7 7" />
        </svg>
      </button>
      <button
        type="button"
        className="phrase-line"
        disabled={disabled}
        onClick={() => play(phrases[current])}
      >
        <span className="phrase-action">
          <svg
            viewBox="0 0 16 16"
            width="14"
            height="14"
            aria-hidden="true"
            fill="currentColor"
          >
            <path d="M4 2 14 8 4 14Z" />
          </svg>
          {number}
        </span>
        {/* Size for the longest line so the controls stay still as speech advances. */}
        <span className="phrase-caption" lang={language}>
          {phrases.map((phrase, i) => (
            <span key={phrase.start} aria-hidden={i !== current}>
              {phrase.text}
            </span>
          ))}
        </span>
      </button>
      <button
        type="button"
        disabled={disabled || current === phrases.length - 1}
        onClick={() => play(phrases[current + 1])}
        aria-label={t("next")}
        title={t("next")}
      >
        <svg
          viewBox="0 0 24 24"
          width="18"
          height="18"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m9 5 7 7-7 7" />
        </svg>
      </button>
      {estimated && <p>{t("estimated")}</p>}
    </div>
  );
}
