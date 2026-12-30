import {
  createContext,
  useContext,
  type RefObject,
  useEffect,
  useState,
} from "react";
import type { PatientAudioEntry } from "../../patientAudio/PatientAudioBank";

export type Narration = {
  audio: RefObject<HTMLAudioElement | null>;
  source: string | null;
  bankSource?: string;
  cue?: string;
  textVisible: boolean;
  language: string;
  audioMode: boolean;
  autoPlay: boolean;
  locked: boolean;
  failed: boolean;
} & (
  | { switchMode: (mode: "standard" | "real_time") => void; rehearsal?: never }
  | {
      switchMode?: never;
      rehearsal: { retrySource: () => void; phraseEnds: readonly number[] };
    }
);

export const NarrationContext = createContext<Narration | null>(null);

export const useNarration = () => useContext(NarrationContext);

// Let the bank finish its normal download before assigning the native player a
// source. Attaching the remote URL immediately starts a second, competing fetch.
// Keep direct playback available if the cache fails or takes too long.
export function useNarrationSource(entry?: PatientAudioEntry) {
  const remote = entry?.audioUrl;
  const local = entry?.blobUrl;
  const failed = entry?.status === "error";
  const [delayed, setDelayed] = useState<string>();
  const [playingDirect, setPlayingDirect] = useState<string>();
  useEffect(() => {
    if (!remote || local || failed) return;
    const timer = window.setTimeout(() => setDelayed(remote), 5000);
    return () => window.clearTimeout(timer);
  }, [remote, local, failed]);
  useEffect(() => {
    if (delayed && delayed !== remote) setDelayed(undefined);
    if (playingDirect && playingDirect !== remote) setPlayingDirect(undefined);
  }, [delayed, playingDirect, remote]);

  // If the learner already started the fallback, a late download must not
  // reset the playback position. Otherwise return to the normal autoplay path.
  const direct =
    remote &&
    (playingDirect === remote || (!local && (delayed === remote || failed)));
  return {
    source: (direct ? remote : local) ?? null,
    onPlay: () => {
      if (direct) setPlayingDirect(remote);
    },
  };
}
