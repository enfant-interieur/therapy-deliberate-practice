import { useEffect, useRef, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFullscreen } from "../minigames/hooks/useFullscreen";
import { PatientPlayback } from "./PatientPlayback";
import { usePatientStage } from "./usePatientStage";
import { framings, type Framing } from "./camera";
import { characterName, type Character } from "./cast";
import { CharacterPicker } from "./CharacterPicker";
import { ScenePicker } from "./ScenePicker";
import "./PatientStage.css";

function PatientStill({ image }: { image: HTMLImageElement }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const target = host.current;
    target?.replaceChildren(image);
    return () => {
      image.remove();
    };
  }, [image]);
  return <div ref={host} className="patient-still" aria-hidden="true" />;
}

export function AvatarStage({
  speaking,
  onCharacterChange,
}: {
  speaking: boolean;
  onCharacterChange?: (character: Character) => void;
}) {
  const { t } = useTranslation();
  // Hold the current single shot while a foreground partner is loading.
  const [{ framing, single }, setShot] = useState<{
    framing: Framing;
    single: Exclude<Framing, "dialogue">;
  }>({ framing: "wide", single: "wide" });
  const toggleGroup = useId();
  const {
    picker,
    cast,
    activeFraming,
    view,
    canvas,
    attempt,
    retry,
    narration,
    analysis,
    bars,
  } = usePatientStage(framing, single);
  const character = cast.current;
  // Report only successful swaps. The preview can offer a matching
  // example while practice keeps the recorded patient line.
  useEffect(() => {
    onCharacterChange?.(character);
  }, [character, onCharacterChange]);
  const { backdrop } = picker;
  const still = view === "portrait" || view === "unavailable";
  const hasImage = view === "ready" || (backdrop && !backdrop.seat);
  const label = [t("practice.avatar.character"), characterName[cast.current]];
  if (backdrop && hasImage) {
    label.push(
      t("scene.places." + backdrop.id),
      t("scene." + (still ? "wide" : activeFraming)),
    );
  }
  const [stage, setStage] = useState<HTMLDivElement | null>(null);
  const { isFullscreen, isSupported, toggle } = useFullscreen(stage);
  const [failed, setFailed] = useState(false);
  const status =
    picker.failed && !backdrop
      ? t("scene.chooseAnother")
      : view === "ready" && speaking
        ? analysis === "unavailable"
          ? t("scene.noSync")
          : t("practice.avatar.speaking")
        : t("practice.avatar." + view);
  return (
    <div ref={setStage} className="patient-stage" data-expanded={isFullscreen}>
      <div
        className="patient-avatar-frame"
        data-avatar-view={view}
        data-environment={backdrop?.id}
        data-character={cast.current}
        data-framing={still ? "wide" : activeFraming}
        data-analysis={
          view === "ready" && narration?.source ? analysis : undefined
        }
      >
        <div
          className="patient-image"
          role="img"
          aria-label={label.join(" · ")}
          aria-busy={!!cast.pending || (!hasImage && !picker.failed)}
        >
          {backdrop && !backdrop.seat && (
            <PatientStill image={backdrop.image} />
          )}
          {!hasImage && (
            <span className="patient-stage-loading">
              {picker.failed
                ? t("scene.chooseAnother")
                : t("practice.avatar.loading")}
            </span>
          )}
          {!still && (
            <canvas
              key={attempt}
              ref={canvas}
              aria-hidden="true"
              className={view === "ready" ? "is-ready" : ""}
            />
          )}
        </div>
        {stage && isSupported && (
          <button
            type="button"
            className="patient-expand"
            aria-label={t(isFullscreen ? "scene.collapse" : "scene.expand")}
            title={t(isFullscreen ? "scene.collapse" : "scene.expand")}
            onClick={() => {
              setFailed(false);
              void toggle().catch(() => setFailed(true));
            }}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path
                d={
                  isFullscreen
                    ? "M3 9h6V3m6 0v6h6M3 15h6v6m6 0v-6h6"
                    : "M9 3H3v6m18 0V3h-6M3 15v6h6m6 0h6v-6"
                }
              />
            </svg>
          </button>
        )}
      </div>
      <div className="patient-camera">
        <div className="patient-avatar-caption">
          <span role="status">{status}</span>
          {view === "unavailable" && (
            <button type="button" onClick={retry}>
              {t("scene.retry3d")}
            </button>
          )}
        </div>
        {view === "ready" && (
          <fieldset className="patient-framings">
            <legend className="sr-only">{t("scene.framing")}</legend>
            {framings.map((key) => (
              <label key={key}>
                <input
                  type="radio"
                  name={toggleGroup}
                  value={key}
                  checked={(picker.failed ? activeFraming : framing) === key}
                  onChange={() => {
                    setShot({
                      framing: key,
                      single: key === "dialogue" ? single : key,
                    });
                    if (key === "dialogue" && picker.dialogueFailed && backdrop)
                      picker.choose(backdrop.id);
                  }}
                />
                <span>{t("scene." + key)}</span>
              </label>
            ))}
          </fieldset>
        )}
      </div>
      {failed && <p role="status">{t("scene.expandError")}</p>}
      <CharacterPicker cast={cast} disabled={view === "loading"} />
      <div className="patient-stage-tools">
        {narration && <PatientPlayback narration={narration} bars={bars} />}
        <ScenePicker {...picker} />
      </div>
    </div>
  );
}

export function PatientAvatar({ speaking }: { speaking: boolean }) {
  const { t } = useTranslation();
  const [enabled, setEnabled] = useState(false);
  return (
    <section
      aria-label={t("practice.avatar.label")}
      className="patient-avatar-card"
    >
      <div className="patient-avatar-controls">
        <div>
          <p className="studio-eyebrow">{t("practice.avatar.label")}</p>
          {!enabled && (
            <p className="text-sm text-slate-300">
              {t("practice.avatar.description")}
            </p>
          )}
        </div>
        <button
          type="button"
          aria-pressed={enabled}
          className="studio-secondary patient-avatar-toggle"
          onClick={() => setEnabled((shown) => !shown)}
        >
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
          >
            <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z M4 7.5 12 12l8-4.5M12 12v9" />
          </svg>
          {t(enabled ? "practice.avatar.hide" : "practice.avatar.show")}
        </button>
      </div>
      {enabled && <AvatarStage speaking={speaking} />}
    </section>
  );
}
