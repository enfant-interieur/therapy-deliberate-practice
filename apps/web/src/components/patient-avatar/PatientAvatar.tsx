import { useEffect, useRef, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { asSceneUrl } from "./assets";
import type { Environment } from "./locations";
import { useStageScreen } from "./useStageScreen";
import { PatientPlayback } from "./PatientPlayback";
import { usePatientStage } from "./usePatientStage";
import { framings, type Framing } from "./camera";
import type { CameraMode } from "./cinema";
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

// The rehearsal opens directly on a full-body shot. If preparation takes a
// while, show the matching frame without blocking the model, voice or player.
function OpeningFrame({
  place,
  person,
}: {
  place: Environment;
  person: Character;
}) {
  const [visible, setVisible] = useState(false);
  const [decoded, setDecoded] = useState(false);
  useEffect(() => {
    const net = (
      navigator as Navigator & { connection?: { saveData?: boolean } }
    ).connection;
    if (net?.saveData) return;
    const timer = window.setTimeout(() => setVisible(true), 350);
    return () => window.clearTimeout(timer);
  }, []);
  if (!visible) return null;
  return (
    <div
      className="patient-still patient-opening"
      aria-hidden="true"
      data-place={place}
    >
      <img
        src={asSceneUrl(place, "still", person)}
        alt=""
        decoding="async"
        fetchPriority="low"
        style={{ visibility: decoded ? "visible" : "hidden" }}
        onLoad={() => setDecoded(true)}
      />
    </div>
  );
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
    framing: CameraMode;
    single: Exclude<Framing, "dialogue">;
  }>({ framing: "wide", single: "wide" });
  const toggleGroup = useId();
  const {
    picker,
    cast,
    activeFraming,
    canDirect,
    view,
    canvas,
    attempt,
    retry,
    narration,
    analysis,
    wave,
  } = usePatientStage(framing, single);
  const modes: readonly CameraMode[] = canDirect
    ? [...framings, "cinema"]
    : framings;
  const selected =
    picker.failed || framing === "cinema" ? activeFraming : framing;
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
  const { expanded, windowed, compact, toggle, toggleControls, failed } =
    useStageScreen(stage);
  const playback = narration && (
    <PatientPlayback
      narration={narration}
      bars={wave?.bars ?? null}
      levels={wave?.levels ?? null}
    />
  );
  const rehearsal = !!narration?.rehearsal;
  const controlsLabel = t(
    compact ? "scene.showControls" : "scene.hideControls",
  );
  const status =
    picker.failed && !backdrop
      ? t("scene.chooseAnother")
      : view === "ready" && speaking
        ? analysis === "unavailable"
          ? t("scene.noSync")
          : t("practice.avatar.speaking")
        : t("practice.avatar." + view);
  return (
    <div
      ref={setStage}
      className="patient-stage"
      data-expanded={expanded}
      data-windowed={windowed || undefined}
      data-compact={compact || undefined}
      role={windowed ? "dialog" : undefined}
      aria-label={windowed ? t("practice.avatar.label") : undefined}
      aria-modal={windowed || undefined}
    >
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
          {rehearsal && view === "loading" && !hasImage && !picker.failed && (
            <OpeningFrame
              key={character + ":" + picker.requested}
              place={picker.requested}
              person={character}
            />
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
        {stage && (
          <button
            type="button"
            className="patient-expand"
            aria-label={t(expanded ? "scene.collapse" : "scene.expand")}
            title={t(expanded ? "scene.collapse" : "scene.expand")}
            onClick={() => void toggle()}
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
                  expanded
                    ? "M3 9h6V3m6 0v6h6M3 15h6v6m6 0v-6h6"
                    : "M9 3H3v6m18 0V3h-6M3 15v6h6m6 0h6v-6"
                }
              />
            </svg>
          </button>
        )}
        {expanded && (
          <button
            type="button"
            className="patient-options"
            aria-label={controlsLabel}
            title={controlsLabel}
            aria-expanded={!compact}
            onClick={toggleControls}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {compact ? (
                <>
                  <path d="M3 7h4m5 0h9M3 17h10m5 0h3" />
                  <circle cx="9.5" cy="7" r="2.5" />
                  <circle cx="15.5" cy="17" r="2.5" />
                </>
              ) : (
                <path d="M3 5h18v14H3zM7 15l5-5 5 5" />
              )}
            </svg>
          </button>
        )}
      </div>
      {rehearsal && playback}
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
          <fieldset
            className="patient-framings"
            data-cinema={canDirect || undefined}
          >
            <legend className="sr-only">{t("scene.framing")}</legend>
            {modes.map((key) => (
              <label
                key={key}
                title={key === "cinema" ? t("scene.cinemaHelp") : undefined}
              >
                <input
                  type="radio"
                  name={toggleGroup}
                  value={key}
                  checked={selected === key}
                  aria-description={
                    key === "cinema" ? t("scene.cinemaHelp") : undefined
                  }
                  onChange={() => {
                    setShot({
                      framing: key,
                      single:
                        key === "dialogue"
                          ? single
                          : key === "cinema"
                            ? "wide"
                            : key,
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
      <CharacterPicker
        cast={cast}
        disabled={view === "loading"}
        story={rehearsal}
      />
      <div className="patient-stage-tools">
        {!rehearsal && playback}
        <ScenePicker {...picker} />
      </div>
    </div>
  );
}

export function PatientAvatar({ speaking }: { speaking: boolean }) {
  const { t } = useTranslation();
  const [enabled, setEnabled] = useState(false);
  const description = useId();
  return (
    <section
      aria-label={t("practice.avatar.label")}
      className="patient-avatar-card"
    >
      <div className="patient-avatar-controls">
        <div className={enabled ? undefined : "patient-avatar-intro"}>
          <p className="studio-eyebrow">{t("practice.avatar.label")}</p>
          {!enabled && (
            <p id={description} className="text-sm text-slate-300">
              {t("practice.avatar.description")}
            </p>
          )}
        </div>
        <button
          type="button"
          aria-pressed={enabled}
          aria-describedby={enabled ? undefined : description}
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
