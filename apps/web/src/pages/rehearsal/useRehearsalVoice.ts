import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { loadRehearsalClip } from "../../components/patient-avatar/assets";
import {
  rehearsalFile,
  type StoryPart,
} from "../../components/patient-avatar/rehearsalFile";
import type { Character } from "../../components/patient-avatar/cast";
import {
  getBlobUrlForAudio,
  revokeBlobUrl,
  toBlobUrl,
} from "../../patientAudio/cache";

export function useRehearsalVoice(
  person: Character,
  language: "en" | "fr",
  part: StoryPart,
) {
  const audio = useRef<HTMLAudioElement>(null);
  const visit = useId();
  const loaded = useRef(new Set<string>());
  const [retry, setRetry] = useState(0);
  // Separate the stored asset from its playback attempt. An A → B → A
  // switch reuses the bytes but starts a new, paused player.
  const key = useMemo(
    () => ({
      path: "rehearsal/" + visit + "/" + rehearsalFile(person, language, part),
      retry,
    }),
    [visit, person, language, part, retry],
  );
  const [playing, setPlaying] = useState<typeof key>();
  const [clip, setClip] = useState<{ key: typeof key; url?: string }>();
  const source = clip?.key === key ? (clip.url ?? null) : null;
  const failed = clip?.key === key && !clip.url;

  // WebKit can request another byte range after a player is detached.
  // Keep only selected synthetic clips for this visit (at most 24 × 160 KiB).
  useEffect(() => {
    const paths = loaded.current;
    return () => {
      paths.forEach(revokeBlobUrl);
      paths.clear();
    };
  }, []);

  useEffect(() => {
    const cached = getBlobUrlForAudio(key.path);
    if (cached) {
      setClip({ key, url: cached });
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const fail = () => {
      if (signal.aborted) return;
      controller.abort();
      setClip({ key });
    };
    const timeout = window.setTimeout(fail, 10000);
    void Promise.resolve()
      .then(() => loadRehearsalClip(signal, person, language, part))
      .then((blob) => {
        if (signal.aborted) return;
        const url = toBlobUrl(key.path, blob);
        loaded.current.add(key.path);
        setClip({ key, url });
      })
      .catch(fail)
      .finally(() => clearTimeout(timeout));
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [key, person, language, part]);

  useLayoutEffect(() => {
    const element = audio.current;
    if (!element || !source) return;
    return () => {
      element.pause();
      element.removeAttribute("src");
      element.load();
    };
  }, [source]);

  const stop = () =>
    setPlaying((current) => (current === key ? undefined : current));
  return {
    audio,
    source,
    failed,
    speaking: !!source && playing === key,
    retrySource: () => {
      revokeBlobUrl(key.path);
      loaded.current.delete(key.path);
      setRetry((value) => value + 1);
    },
    player: {
      ref: audio,
      src: source ?? undefined,
      onPlaying: () => setPlaying(key),
      onPause: stop,
      onEnded: stop,
      onWaiting: stop,
      onError: () =>
        setClip((current) => (current?.key === key ? { key } : current)),
    },
  };
}
