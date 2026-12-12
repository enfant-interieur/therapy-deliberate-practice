import { getPatientBlob } from "../../patientAudio/cache";

const RATE = 16000;
const MAX_SECONDS = 120;
const MAX_BYTES = 6 * 1024 * 1024;
const STEP = 0.02;

export type SpeechEnvelope = (time: number) => number;

// One short energy window per 20 ms. Keep only the envelope, never decoded
// samples. The same time yields the same pose after a seek or a replay.
export function speechEnvelope(
  buffer: Pick<
    AudioBuffer,
    "sampleRate" | "length" | "numberOfChannels" | "getChannelData"
  >,
): SpeechEnvelope | null {
  if (
    buffer.sampleRate !== RATE ||
    buffer.length <= 0 ||
    buffer.length > RATE * MAX_SECONDS ||
    buffer.numberOfChannels < 1 ||
    buffer.numberOfChannels > 2
  )
    return null;
  const stride = RATE * STEP;
  const levels = new Float32Array(Math.ceil(buffer.length / stride));
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const samples = buffer.getChannelData(channel);
    for (let i = 0; i < levels.length; i++) {
      const start = i * stride;
      const end = Math.min(samples.length, start + stride);
      let sum = 0;
      for (let j = start; j < end; j++) sum += samples[j] * samples[j];
      levels[i] = Math.max(levels[i], Math.sqrt(sum / (end - start)));
    }
  }
  // Ignore isolated clicks when finding the loud end of a typical phrase.
  const sorted = levels.slice().sort();
  const ceiling = Math.max(0.035, sorted[Math.floor(sorted.length * 0.96)]);
  const floor = Math.max(0.004, ceiling * 0.045);
  let open = 0;
  for (let i = 0; i < levels.length; i++) {
    const target = Math.sqrt(
      Math.max(0, Math.min(1, (levels[i] - floor) / (ceiling - floor))),
    );
    open += (target - open) * (target > open ? 0.57 : 0.4);
    levels[i] = open < 0.015 ? 0 : open;
  }
  const duration = buffer.length / RATE;
  return (seconds) => {
    if (!(seconds >= 0 && seconds < duration)) return 0;
    const position = seconds / STEP;
    const i = Math.floor(position);
    return levels[i] + ((levels[i + 1] ?? 0) - levels[i]) * (position - i);
  };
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
      const curve = speechEnvelope(decoded);
      if (!current() || performance.now() >= deadline) return;
      if (!curve) return;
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
      return { time, energy: envelope?.(time) ?? 0 };
    },
    dispose: () => {
      disposed = true;
      clearTimeout(timeout);
      events.forEach((name) => audio.removeEventListener(name, update));
      envelope = null;
    },
  };
}
