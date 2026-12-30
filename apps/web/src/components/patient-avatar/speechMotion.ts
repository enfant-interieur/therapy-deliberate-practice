import { readRecordedMotion } from "./recordedMotion";
import { getPatientBlob } from "../../patientAudio/cache";
import {
  buildTrack,
  measureFrames,
  rate,
  step,
  sampleTrack,
  type Track,
  type Timeline,
  type Samples,
} from "./articulation";
import type { Cue } from "./speechHints";
import type { Work } from "./speechWorker";
import AnalyzeSpeech from "./speechWorker.ts?worker";

const MAX_SECONDS = 120;
const MAX_BYTES = 6 * 1024 * 1024;
type Pcm = Samples & { sampleRate: number };
export type SpeechEnvelope = (time: number) => number;
export type SpeechState = "analyzing" | "synced" | "unavailable";
function supported(buffer: Pcm) {
  return (
    buffer.sampleRate === rate &&
    buffer.length > 0 &&
    buffer.length <= rate * MAX_SECONDS &&
    buffer.numberOfChannels >= 1 &&
    buffer.numberOfChannels <= 2
  );
}

function envelope(levels: Float32Array): SpeechEnvelope {
  const values = levels.slice();
  let open = 0;
  for (let i = 0; i < values.length; i++) {
    open += (values[i] - open) * (values[i] > open ? 0.44 : 0.27);
    values[i] = open < 0.015 ? 0 : open;
  }
  return (time) => {
    if (!(time >= 0 && time < values.length * step)) return 0;
    const at = time / step;
    const i = Math.floor(at);
    return values[i] + ((values[i + 1] ?? 0) - values[i]) * (at - i);
  };
}

export function speechEnvelope(buffer: Pcm) {
  if (!supported(buffer)) return null;
  const { volume, floor, ceiling } = measureFrames(buffer);
  return envelope(
    volume.map((x) =>
      Math.sqrt(Math.max(0, Math.min(1, (x - floor) / (ceiling - floor)))),
    ),
  );
}

async function offlineTrack(buffer: Pcm, signal: AbortSignal, cue?: Cue) {
  if (typeof Worker !== "undefined") {
    let worker: Worker | undefined;
    try {
      worker = new AnalyzeSpeech();
      const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
        buffer.getChannelData(i).slice(),
      );
      const pending = worker;
      return await new Promise<Track>((resolve, reject) => {
        const stop = () => reject(new Error("speech_analysis_cancelled"));
        signal.addEventListener("abort", stop, { once: true });
        pending.onmessage = (event: MessageEvent<Track>) => {
          signal.removeEventListener("abort", stop);
          resolve(event.data);
        };
        pending.onerror = pending.onmessageerror = stop;
        pending.postMessage(
          { channels, cue } satisfies Work,
          channels.map((c) => c.buffer),
        );
      });
    } catch {
      if (signal.aborted) return;
      // Restricted browsers can still run the same bounded, yielding pass.
    } finally {
      worker?.terminate();
    }
  }
  return buildTrack(buffer, measureFrames(buffer), () => !signal.aborted, cue);
}

export type NarrationTrack = ReturnType<typeof followNarration>;
export function followNarration(
  audio: HTMLAudioElement,
  source: string,
  onChange: () => void,
  onWave: (bars: number[], levels: Float32Array) => void,
  options?: {
    cue?: Cue;
    bankSource?: string;
    rehearsal?: boolean;
    onState?: (state: SpeechState) => void;
  },
) {
  const blob = getPatientBlob(options?.bankSource ?? source);
  const matches = () =>
    audio.getAttribute("src") === source &&
    (!audio.currentSrc || audio.currentSrc === audio.src);
  const job = new AbortController();
  const current = () => !job.signal.aborted && matches();
  let energy: SpeechEnvelope | undefined;
  let motion: Timeline | undefined;
  let started = false,
    waiting = false,
    disposed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const fail = () => {
    if (!current()) return;
    job.abort();
    energy = motion = undefined;
    options?.onState?.("unavailable");
    onChange();
  };
  async function prepare() {
    if (started || !current()) return;
    if (
      !blob ||
      !blob.size ||
      blob.size > MAX_BYTES ||
      (!options?.rehearsal && typeof OfflineAudioContext === "undefined")
    ) {
      fail();
      return;
    }
    if (!(audio.duration > 0)) return;
    if (audio.duration > MAX_SECONDS) {
      fail();
      return;
    }
    started = true;
    options?.onState?.("analyzing");
    const deadline = performance.now() + 5000;
    timer = setTimeout(fail, 5000);
    try {
      const bytes = await blob.arrayBuffer();
      if (!current()) return;
      // The published examples already have mouth weights synchronized to
      // their own audio. Older examples use the exercise analyzer instead.
      let track = options?.rehearsal
        ? readRecordedMotion(bytes, audio.duration)
        : undefined;
      if (!track) {
        if (
          performance.now() >= deadline ||
          typeof OfflineAudioContext === "undefined"
        )
          return fail();
        // No live audio graph, media capture, extra network read or second player.
        const decoded = await new OfflineAudioContext(
          1,
          1,
          rate,
        ).decodeAudioData(bytes);
        if (!current()) return;
        if (!supported(decoded) || performance.now() >= deadline) return fail();
        track = await offlineTrack(decoded, job.signal, options?.cue);
        if (!current()) return;
        if (!track || performance.now() >= deadline) return fail();
      }
      energy = envelope(track.levels);
      motion = sampleTrack(track, audio.duration);
      const bars = new Array<number>(52).fill(0);
      for (let i = 0; i < track.levels.length; i++) {
        const j = Math.floor((i * bars.length) / track.levels.length);
        bars[j] = Math.max(bars[j], track.levels[i]);
      }
      onWave(bars, track.levels);
      options?.onState?.("synced");
      onChange();
    } catch {
      fail();
    } finally {
      clearTimeout(timer);
    }
  }
  const active = () =>
    !disposed &&
    matches() &&
    !waiting &&
    !audio.paused &&
    !audio.seeking &&
    !audio.ended &&
    !audio.error &&
    audio.readyState >= 3;
  function update(event: Event) {
    if (disposed) return;
    // A reused element can dispatch the outgoing clip's 'emptied' and
    // 'durationchange' events after React has written the new src. Wait for
    // matching metadata instead of cancelling the incoming analysis.
    if (audio.getAttribute("src") === source && !matches()) return;
    if (!matches() || event.type === "error") {
      if (matches()) fail();
      job.abort();
      energy = motion = undefined;
    } else {
      if (
        ["waiting", "seeking", "emptied"].includes(event.type) ||
        (event.type === "stalled" && audio.readyState < 3)
      )
        waiting = true;
      if (["playing", "seeked", "canplay"].includes(event.type))
        waiting = false;
      if (["loadedmetadata", "durationchange", "playing"].includes(event.type))
        void prepare();
    }
    onChange();
  }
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
    "ratechange",
  ];
  events.forEach((e) => audio.addEventListener(e, update));
  void prepare();
  return {
    active,
    pose() {
      if (
        disposed ||
        !matches() ||
        audio.ended ||
        audio.error ||
        !Number.isFinite(audio.currentTime) ||
        audio.currentTime <= 0
      )
        return {
          time: 0,
          // The performer rests at the end. The lens holds the final shot
          // until a replay or seek returns the viewer to the opening frame.
          cameraTime:
            !disposed &&
            matches() &&
            audio.ended &&
            Number.isFinite(audio.currentTime)
              ? audio.currentTime
              : 0,
          energy: 0,
          motion: undefined,
        };
      const time = audio.currentTime;
      return {
        time,
        cameraTime: time,
        energy: energy?.(time) ?? 0,
        motion: motion?.(time),
      };
    },
    dispose() {
      disposed = true;
      job.abort();
      clearTimeout(timer);
      events.forEach((e) => audio.removeEventListener(e, update));
      energy = motion = undefined;
    },
  };
}
