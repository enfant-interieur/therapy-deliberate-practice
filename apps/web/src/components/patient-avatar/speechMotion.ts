import { listeningSections, sectionsReady } from "./listeningSections";
import { getPatientBlob } from "../../patientAudio/cache";

import { articulation, measureFrames, type Timeline } from "./articulation";

const RATE = 16000;
const MAX_SECONDS = 120;
const MAX_BYTES = 6 * 1024 * 1024;
const STEP = 0.02;

export type SpeechEnvelope = (time: number) => number;

// One short energy window per 20 ms. Keep only the envelope, never decoded
// samples. The same time yields the same pose after a seek or a replay.
function analyze(
  buffer: Pick<
    AudioBuffer,
    "sampleRate" | "length" | "numberOfChannels" | "getChannelData"
  >,
) {
  if (
    buffer.sampleRate !== RATE ||
    buffer.length <= 0 ||
    buffer.length > RATE * MAX_SECONDS ||
    buffer.numberOfChannels < 1 ||
    buffer.numberOfChannels > 2
  )
    return null;
  const frames = measureFrames(buffer);
  const { floor, ceiling } = frames;
  const levels = frames.volume.slice();
  let open = 0;
  for (let i = 0; i < levels.length; i++) {
    const target = Math.sqrt(
      Math.max(0, Math.min(1, (levels[i] - floor) / (ceiling - floor))),
    );
    open += (target - open) * (target > open ? 0.57 : 0.4);
    levels[i] = open < 0.015 ? 0 : open;
  }
  const duration = buffer.length / RATE;
  const curve: SpeechEnvelope = (seconds) => {
    if (!(seconds >= 0 && seconds < duration)) return 0;
    const position = seconds / STEP;
    const i = Math.floor(position);
    return levels[i] + ((levels[i + 1] ?? 0) - levels[i]) * (position - i);
  };
  return { curve, frames };
}

export function speechEnvelope(
  buffer: Parameters<typeof analyze>[0],
): SpeechEnvelope | null {
  return analyze(buffer)?.curve ?? null;
}

export function followNarration(
  audio: HTMLAudioElement,
  source: string,
  onChange: () => void,
  onWave: (levels: number[]) => void,
) {
  const blob = getPatientBlob(source);
  const matches = () =>
    audio.getAttribute("src") === source &&
    (!audio.currentSrc || audio.currentSrc === audio.src);
  let envelope: SpeechEnvelope | null = null;
  let timeline: Timeline | undefined;
  let disposed = false;
  let started = false;
  let expired = false;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let waiting = false;
  const current = () => !disposed && !expired && matches();
  const prepare = async () => {
    if (
      started ||
      !blob ||
      !current() ||
      blob.size > MAX_BYTES ||
      !blob.size ||
      !(audio.duration > 0 && audio.duration <= MAX_SECONDS) ||
      typeof OfflineAudioContext === "undefined"
    )
      return;
    started = true;
    const deadline = performance.now() + 5000;
    timeout = setTimeout(() => {
      expired = true;
    }, 5000);
    try {
      const data = await blob.arrayBuffer();
      if (!current() || performance.now() >= deadline) return;
      // No live AudioContext, media element source, microphone or audio output.
      const decoded = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(
        data,
      );
      if (!current() || performance.now() >= deadline) return;
      const measured = analyze(decoded);
      const valid = () => current() && performance.now() < deadline;
      if (!measured || !valid()) return;
      const { curve, frames } = measured;
      const motion = await articulation(decoded, frames, valid);
      if (!valid() || !motion) return;
      timeline = motion;
      envelope = curve;
      const bars = new Array<number>(52).fill(0);
      const duration = decoded.length / RATE;
      for (let time = 0; time < duration; time += STEP) {
        const index = Math.min(
          bars.length - 1,
          Math.floor((time * bars.length) / duration),
        );
        bars[index] = Math.max(bars[index], curve(time));
      }
      const sections = listeningSections(curve, duration);
      if (!valid()) return;
      audio.dispatchEvent(new CustomEvent(sectionsReady, { detail: sections }));
      onWave(bars);
      onChange();
    } catch {
      // Native playback remains usable if this codec cannot be decoded offline.
    } finally {
      clearTimeout(timeout);
    }
  };
  const active = () =>
    !disposed &&
    matches() &&
    !waiting &&
    !audio.paused &&
    !audio.seeking &&
    !audio.ended &&
    !audio.error &&
    audio.readyState >= 3;
  const update = (event: Event) => {
    if (disposed) return;
    if (
      event.type === "waiting" ||
      (event.type === "stalled" && audio.readyState < 3) ||
      event.type === "seeking" ||
      event.type === "emptied"
    )
      waiting = true;
    if (
      event.type === "playing" ||
      event.type === "seeked" ||
      event.type === "canplay"
    )
      waiting = false;
    if (event.type === "error" || audio.getAttribute("src") !== source) {
      expired = true;
      envelope = null;
      timeline = undefined;
    }
    if (
      event.type === "loadedmetadata" ||
      event.type === "durationchange" ||
      event.type === "playing"
    )
      void prepare();
    onChange();
  };
  const events = [
    "playing",
    "pause",
    "ended",
    "waiting",
    "stalled",
    "seeking",
    "seeked",
    "canplay",
    "emptied",
    "error",
    "loadedmetadata",
    "durationchange",
  ];
  events.forEach((name) => audio.addEventListener(name, update));
  void prepare();
  return {
    active,
    pose: () => {
      const time = audio.currentTime;
      return { time, energy: envelope?.(time) ?? 0, motion: timeline?.(time) };
    },
    dispose: () => {
      disposed = true;
      clearTimeout(timeout);
      events.forEach((name) => audio.removeEventListener(name, update));
      envelope = null;
      timeline = undefined;
    },
  };
}
