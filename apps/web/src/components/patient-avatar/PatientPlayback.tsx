import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  sectionsReady,
  watchSection,
  type ListeningSection,
} from "./listeningSections";
import "./PatientListening.css";
import type { Narration } from "./narration";

const clock = (seconds: number) =>
  Math.floor(seconds / 60) +
  ":" +
  String(Math.floor(seconds % 60)).padStart(2, "0");

function Timeline({
  narration,
  bars,
}: {
  narration: Narration;
  bars: number[] | null;
}) {
  const { t } = useTranslation();
  const { audio, locked, source } = narration;
  const { t: listen, i18n } = useTranslation("listening");
  const [speed, setSpeed] = useState(1);
  const [sections, setSections] = useState<ListeningSection[]>([]);
  const [selected, setSelected] = useState<ListeningSection>();
  const [expanded, setExpanded] = useState(false);
  const cancel = useRef<(() => void) | undefined>(undefined);
  const justEnded = useRef(false);
  const [media, setMedia] = useState({ playing: false, time: 0, duration: 0 });
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const player = audio.current;
    if (!player) return;
    const ready = (event: Event) => {
      if (player.getAttribute("src") === source)
        setSections((event as CustomEvent<ListeningSection[]>).detail);
    };
    const update = (event?: Event) => {
      if (player.getAttribute("src") !== source) return;
      if (event?.type === "ended") justEnded.current = true;
      else if (event?.type === "play" || player.currentTime > 0)
        justEnded.current = false;
      setSpeed(player.playbackRate);
      setMedia({
        playing: !player.paused && !player.ended && !player.error,
        time: player.currentTime || 0,
        duration: Number.isFinite(player.duration) ? player.duration : 0,
      });
      if (player.error) setFailed(true);
      else if (!player.paused) setFailed(false);
    };
    const events = [
      "play",
      "pause",
      "ended",
      "error",
      "ratechange",
      "timeupdate",
      "durationchange",
      "loadedmetadata",
      "seeked",
    ];
    player.addEventListener(sectionsReady, ready);
    events.forEach((name) => player.addEventListener(name, update));
    update();
    return () => {
      player.removeEventListener(sectionsReady, ready);
      events.forEach((name) => player.removeEventListener(name, update));
      if (cancel.current) {
        cancel.current();
        cancel.current = undefined;
        if (player.getAttribute("src") === source) player.pause();
      }
    };
  }, [audio, source]);

  useEffect(() => {
    if ((locked || !bars) && cancel.current) audio.current?.pause();
  }, [locked, bars, audio]);

  const cancelSection = () => {
    cancel.current?.();
    cancel.current = undefined;
    setSelected(undefined);
  };

  const play = async (from?: number, part?: ListeningSection) => {
    const player = audio.current;
    if (!player || player.getAttribute("src") !== source) return;
    if (from === undefined && !player.paused) {
      player.pause();
      return;
    }
    if (locked) return;
    cancelSection();
    const current = () =>
      audio.current === player && player.getAttribute("src") === source;
    try {
      if (from !== undefined || player.ended) player.currentTime = from ?? 0;
      if (part) {
        setSelected(part);
        cancel.current = watchSection(player, part, current, cancelSection);
      }
      await player.play();
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      if (current()) {
        cancelSection();
        setFailed(true);
      }
    }
  };

  const back = () => {
    const player = audio.current;
    if (!player) return;
    // The native player rewinds to zero on completion. In that case the
    // learner most recently heard the end, not the beginning, of the cue.
    const at =
      justEnded.current || player.ended ? media.duration : player.currentTime;
    void play(Math.max(0, at - 5));
  };
  const rates = [0.75, 1, 1.25, 1.5];
  if (!rates.includes(speed)) rates.push(speed);
  const disabled = locked || !media.duration;
  const hasParts = bars && sections.length > 1;
  const progress = media.duration
    ? Math.min(100, (100 * media.time) / media.duration)
    : 0;
  return (
    <>
      <div className="patient-transport">
        <button
          type="button"
          className="patient-play"
          aria-label={t(
            media.playing ? "practice.voice.pause" : "practice.voice.play",
          )}
          disabled={locked && !media.playing}
          onClick={() => void play()}
        >
          <svg
            viewBox="0 0 24 24"
            width="21"
            height="21"
            aria-hidden="true"
            fill="currentColor"
          >
            <path
              d={
                media.playing
                  ? "M6 4h4v16H6zM14 4h4v16h-4z"
                  : "M7 3.8a1 1 0 0 1 1.5-.86l13 8.2a1 1 0 0 1 0 1.72l-13 8.2A1 1 0 0 1 7 20.2z"
              }
            />
          </svg>
        </button>
        <div className="patient-track">
          <div className="patient-wave" aria-hidden="true">
            {selected && media.duration > 0 && (
              <div
                className="listening-range"
                style={{
                  left: (100 * selected.start) / media.duration + "%",
                  width:
                    (100 * (selected.end - selected.start)) / media.duration +
                    "%",
                }}
              />
            )}
            {bars ? (
              bars.map((height, index) => (
                <span
                  key={index}
                  style={{
                    height: 9 + height * 91 + "%",
                    background:
                      index * 100 < progress * bars.length
                        ? "var(--voice-highlight)"
                        : undefined,
                  }}
                />
              ))
            ) : (
              <div className="patient-line" style={{ width: progress + "%" }} />
            )}
          </div>
          <input
            type="range"
            className="patient-seek"
            aria-label={t("practice.voice.seek")}
            aria-valuetext={clock(media.time) + " / " + clock(media.duration)}
            min={0}
            max={media.duration || 1}
            step={0.1}
            disabled={!media.duration || locked}
            value={Math.min(media.time, media.duration)}
            onChange={(event) => {
              const player = audio.current;
              if (player && player.getAttribute("src") === source && !locked) {
                cancelSection();
                justEnded.current = false;
                player.currentTime = event.currentTarget.valueAsNumber;
                setMedia({ ...media, time: player.currentTime });
              }
            }}
          />
        </div>
        <span className="patient-time" aria-hidden="true">
          {clock(media.time)} / {clock(media.duration)}
        </span>
        <button
          type="button"
          className="patient-replay"
          disabled={locked || !media.duration}
          aria-label={t("practice.voice.replay")}
          title={t("practice.voice.replay")}
          onClick={() => void play(0)}
        >
          <svg
            viewBox="0 0 24 24"
            width="20"
            height="20"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M3 4v6h6M3.5 10a9 9 0 1 1 1.8 8" />
          </svg>
        </button>
      </div>
      <div className="patient-listening">
        <button
          type="button"
          className="listening-back"
          aria-label={listen("back")}
          title={listen("back")}
          disabled={disabled}
          onClick={back}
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
            <path d="M8 4 3 9l5 5M3 9h11a6 6 0 0 1 0 12h-3" />
          </svg>
          {listen("backShort")}
        </button>
        <label className="listening-speed">
          <span>{listen("speed")}</span>
          <select
            aria-label={listen("speedLabel")}
            value={speed}
            disabled={disabled}
            onChange={(event) => {
              const player = audio.current;
              if (player && player.getAttribute("src") === source && !locked) {
                player.playbackRate = Number(event.currentTarget.value);
                setSpeed(player.playbackRate);
              }
            }}
          >
            {rates.map((rate) => (
              <option key={rate} value={rate}>
                {rate.toLocaleString(i18n.resolvedLanguage)}×
              </option>
            ))}
          </select>
        </label>
        {hasParts && (
          <button
            className="listening-toggle"
            type="button"
            aria-expanded={expanded}
            disabled={disabled}
            onClick={() => {
              if (expanded && cancel.current) {
                cancelSection();
                audio.current?.pause();
              }
              setExpanded(!expanded);
            }}
          >
            {listen("parts")}
            <svg
              viewBox="0 0 20 20"
              width="16"
              height="16"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d={expanded ? "m5 12 5-5 5 5" : "m5 8 5 5 5-5"} />
            </svg>
          </button>
        )}
      </div>
      {expanded && hasParts && (
        <div
          className="listening-sections"
          role="group"
          aria-label={listen("parts")}
        >
          <p>{listen("hint")}</p>
          {sections.map((part, i) => {
            const number = i + 1;
            const from = clock(part.start),
              to = clock(part.end);
            const playing = selected === part;
            return (
              <button
                type="button"
                key={part.start}
                disabled={disabled}
                aria-label={
                  playing
                    ? listen("pausePart", { number })
                    : listen("partLabel", {
                        number,
                        count: sections.length,
                        from,
                        to,
                      })
                }
                className={playing ? "is-playing" : ""}
                onClick={() =>
                  playing ? audio.current?.pause() : void play(part.start, part)
                }
              >
                <svg
                  viewBox="0 0 16 16"
                  width="14"
                  height="14"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path
                    d={playing ? "M3 2h4v12H3zM9 2h4v12H9z" : "M3 2v12l11-6z"}
                  />
                </svg>
                <span>
                  {listen("part", { number })}
                  <small>
                    {from} – {to}
                  </small>
                </span>
              </button>
            );
          })}
        </div>
      )}
      {failed && <p role="status">{t("practice.voice.unavailable")}</p>}
    </>
  );
}

export function PatientPlayback({
  narration,
  bars,
}: {
  narration: Narration;
  bars: number[] | null;
}) {
  const { t } = useTranslation();
  const { source, autoPlay, failed, locked, audioMode, switchMode } = narration;
  return (
    <div className="patient-playback">
      {audioMode && source && (
        <Timeline key={source} narration={narration} bars={bars} />
      )}
      <div className="patient-voice-mode">
        <p role="status">
          {audioMode
            ? source
              ? t("practice.generatedVoiceDisclosure")
              : t(
                  failed
                    ? "practice.voice.unavailable"
                    : "practice.voice.preparing",
                )
            : t(
                autoPlay
                  ? "practice.voice.automatic"
                  : "practice.generatedVoiceDisclosure",
              )}
        </p>
        <button
          type="button"
          disabled={locked}
          className={audioMode ? "patient-text-mode" : "patient-audio-mode"}
          onClick={() => switchMode(audioMode ? "standard" : "real_time")}
        >
          {!audioMode && (
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
            >
              <path d="M3 10v4M7.5 6v12M12 3v18M16.5 7v10M21 9v6" />
            </svg>
          )}
          {t(audioMode ? "practice.voice.text" : "practice.voice.audio")}
        </button>
      </div>
    </div>
  );
}
