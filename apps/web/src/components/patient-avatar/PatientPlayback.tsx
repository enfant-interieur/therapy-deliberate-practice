import { PhrasePanel } from "./PhrasePanel";
import { phraseTiming, type Phrase } from "./phraseTiming";
import { stopAfterPhrase } from "./phraseReplay";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import "./PatientListening.css";
import type { Narration } from "./narration";

const clock = (seconds: number) =>
  Math.floor(seconds / 60) +
  ":" +
  String(Math.floor(seconds % 60)).padStart(2, "0");

interface PlaybackProps {
  narration: Narration;
  bars: number[] | null;
  levels: Float32Array | null;
}

function Timeline({ narration, bars, levels }: PlaybackProps) {
  const { t } = useTranslation();
  const { audio, locked, source, textVisible, cue, language, rehearsal } =
    narration;
  const id = useId();
  const [following, setFollowing] = useState(false);
  const stop = useRef<(() => void) | undefined>(undefined);
  const { t: listen, i18n } = useTranslation("listening");
  const [speed, setSpeed] = useState(1);
  const justEnded = useRef(false);
  const [media, setMedia] = useState({ playing: false, time: 0, duration: 0 });
  const [failed, setFailed] = useState(false);
  const timing = rehearsal?.phraseEnds ?? levels;
  const phrases = useMemo(
    () =>
      textVisible && cue
        ? phraseTiming(cue, language, media.duration, timing)
        : [],
    [cue, language, media.duration, textVisible, timing],
  );
  useEffect(() => {
    if (!textVisible) setFollowing(false);
  }, [textVisible]);
  useEffect(() => () => stop.current?.(), [source, locked]);
  useEffect(() => {
    const player = audio.current;
    if (!player) return;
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
    events.forEach((name) => player.addEventListener(name, update));
    update();
    return () => {
      events.forEach((name) => player.removeEventListener(name, update));
    };
  }, [audio, source]);

  const play = async (from?: number, phrase?: Phrase) => {
    const player = audio.current;
    if (!player || !source || player.getAttribute("src") !== source) return;
    stop.current?.();
    if (from === undefined && !player.paused) {
      player.pause();
      return;
    }
    if (locked) return;
    const current = () =>
      audio.current === player && player.getAttribute("src") === source;
    let cancel: (() => void) | undefined;
    try {
      if (from !== undefined || player.ended) {
        justEnded.current = false;
        player.currentTime = from ?? 0;
        setMedia((m) => ({ ...m, time: player.currentTime }));
      }
      if (phrase && phrase.end < media.duration) {
        cancel = stopAfterPhrase(player, phrase, source);
        stop.current = cancel;
      }
      await player.play();
    } catch (error) {
      cancel?.();
      if (error instanceof Error && error.name === "AbortError") return;
      if (current()) setFailed(true);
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
                stop.current?.();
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
        {phrases.length > 1 && (
          <button
            type="button"
            className="phrase-toggle"
            aria-label={listen("phrases")}
            title={listen("phrases")}
            aria-expanded={following}
            aria-controls={following ? id : undefined}
            disabled={disabled}
            onClick={() => setFollowing((value) => !value)}
          >
            <svg
              viewBox="0 0 24 24"
              width="20"
              height="20"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            >
              <rect x="2" y="4" width="20" height="16" rx="4" />
              <path d="M6 11h4m4 0h4M6 15h12" />
            </svg>
            <span>{listen("short")}</span>
          </button>
        )}
      </div>
      {following && phrases.length > 1 && (
        <PhrasePanel
          id={id}
          phrases={phrases}
          position={justEnded.current ? media.duration : media.time}
          language={language}
          estimated={!rehearsal}
          disabled={disabled}
          play={(phrase) => void play(phrase.start, phrase)}
        />
      )}
      {failed && <p role="status">{t("practice.voice.unavailable")}</p>}
    </>
  );
}

function playbackStatus({
  audioMode,
  source,
  failed,
  autoPlay,
  rehearsal,
}: Narration) {
  if (!audioMode && autoPlay) return "practice.voice.automatic";
  if (audioMode && !source) {
    if (!failed) return "practice.voice.preparing";
    return rehearsal ? "rehearsal3d.noAudio" : "practice.voice.unavailable";
  }
  return rehearsal ? "rehearsal3d.voices" : "practice.generatedVoiceDisclosure";
}

export function PatientPlayback({ narration, bars, levels }: PlaybackProps) {
  const { t } = useTranslation();
  const { source, failed, locked, audioMode, switchMode, rehearsal } =
    narration;
  return (
    <div className="patient-playback">
      {audioMode && source && (
        <Timeline
          key={source}
          narration={narration}
          bars={bars}
          levels={levels}
        />
      )}
      <div className="patient-voice-mode">
        <p role="status">{t(playbackStatus(narration))}</p>
        {failed && rehearsal && (
          <button
            type="button"
            className="studio-secondary"
            onClick={rehearsal.retrySource}
          >
            {t("rehearsal3d.retry")}
          </button>
        )}
        {switchMode && (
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
        )}
      </div>
    </div>
  );
}
