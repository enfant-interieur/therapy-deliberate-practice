import { useId } from "react";
import { useTranslation } from "react-i18next";
import { SoundCheck } from "./SoundCheck";

type Mode = "spoken" | "typed";

// Choosing a response mode keeps the current prompt playback preference.
// The quiet shortcut switches both the patient and learner to text.
export function ResponseOptions({
  value,
  change,
  disabled,
  switchQuiet,
  canCheckSound,
  openSoundCheck,
  checkingSound,
  closeSoundCheck,
  writeInstead,
}: {
  value: Mode;
  change: (mode: Mode) => void;
  disabled: boolean;
  switchQuiet?: () => void;
  canCheckSound: boolean;
  openSoundCheck?: () => void;
  checkingSound: boolean;
  closeSoundCheck: () => void;
  writeInstead: () => void;
}) {
  const { t } = useTranslation();
  const hint = useId();
  const speaking = value === "spoken";
  const quietText = t(speaking ? "rehearse.quietHint" : "rehearse.speakHint");
  return (
    <>
      <fieldset className="response-modes" disabled={disabled}>
        <legend className="sr-only">{t("practice.inputMode.legend")}</legend>
        <div>
          {(["spoken", "typed"] as const).map((mode) => (
            <label key={mode}>
              <input
                type="radio"
                name="practice-response-input"
                value={mode}
                checked={value === mode}
                onChange={() => change(mode)}
              />
              <span>{t(`practice.inputMode.${mode}.label`)}</span>
              <span className="sr-only">
                {t(`practice.inputMode.${mode}.helper`)}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {(switchQuiet || (speaking && openSoundCheck)) && (
        <div className="response-tools">
          {speaking && openSoundCheck && (
            <button
              type="button"
              className="open-sound-check"
              disabled={!canCheckSound}
              onClick={openSoundCheck}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                width="18"
                height="18"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              >
                <rect x="9" y="2" width="6" height="13" rx="3" />
                <path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3" />
              </svg>
              {t("soundCheck.open")}
            </button>
          )}
          {switchQuiet && (
            <>
              <button
                type="button"
                onClick={switchQuiet}
                aria-describedby={hint}
                title={quietText}
              >
                {t(speaking ? "rehearse.quiet" : "rehearse.speak")}
              </button>
              <span id={hint} className="sr-only">
                {quietText}
              </span>
            </>
          )}
        </div>
      )}
      {canCheckSound && checkingSound && (
        <SoundCheck onClose={closeSoundCheck} onType={writeInstead} />
      )}
    </>
  );
}
