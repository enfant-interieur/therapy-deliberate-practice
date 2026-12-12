import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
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
  const [media, setMedia] = useState({ playing: false, time: 0, duration: 0 });
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const player = audio.current;
    if (!player) return;
    const update = () => {
      if (player.getAttribute("src") !== source) return;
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
      "timeupdate",
      "durationchange",
      "loadedmetadata",
      "seeked",
    ];
    events.forEach((name) => player.addEventListener(name, update));
    update();
    return () =>
      events.forEach((name) => player.removeEventListener(name, update));
  }, [audio, source]);

  const play = async (restart: boolean) => {
    const player = audio.current;
    if (!player || player.getAttribute("src") !== source) return;
    if (!restart && !player.paused) {
      player.pause();
      return;
    }
    if (locked) return;
    try {
      if (restart || player.ended) player.currentTime = 0;
      await player.play();
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      if (audio.current === player && player.getAttribute("src") === source)
        setFailed(true);
    }
  };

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
          onClick={() => void play(false)}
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
          onClick={() => void play(true)}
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
