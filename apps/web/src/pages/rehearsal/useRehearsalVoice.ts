import { useEffect, useMemo, useRef, useState } from "react";
import { loadRehearsalClip } from "../../components/patient-avatar/assets";
import type { Character } from "../../components/patient-avatar/cast";
import { revokeBlobUrl, toBlobUrl } from "../../patientAudio/cache";

// An example belongs to a specific speaker and language. Changing the room,
// camera or response never refetches it. No exercise bank or provider is used.
export function useRehearsalVoice(person: Character, language: "en" | "fr") {
  const audio = useRef<HTMLAudioElement>(null);
  const [retry, setRetry] = useState(0);
  const [playing, setPlaying] = useState<string>();
  // A quick A → B → A must never reuse the first A's revoked object URL.
  const key = useMemo(
    () => ({ path: "rehearsal/" + person + "/" + language + "/" + retry }),
    [person, language, retry],
  );
  const [clip, setClip] = useState<{ key: typeof key; url?: string }>();
  const source = clip?.key === key ? (clip.url ?? null) : null;
  const failed = clip?.key === key && !clip.url;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const fail = () => {
      if (signal.aborted) return;
      controller.abort();
      setClip({ key });
    };
    const timeout = window.setTimeout(fail, 10000);
    void Promise.resolve()
      .then(() => loadRehearsalClip(signal, person, language))
      .then((blob) => {
        if (!signal.aborted) setClip({ key, url: toBlobUrl(key.path, blob) });
      })
      .catch(fail)
      .finally(() => clearTimeout(timeout));
    return () => {
      clearTimeout(timeout);
      controller.abort();
      revokeBlobUrl(key.path);
    };
  }, [key, person, language]);

  useEffect(() => {
    const element = audio.current;
    if (!element || !source) return;
    return () => element.pause();
  }, [source]);

  return {
    audio,
    source,
    failed,
    speaking: !!source && playing === source,
    retrySource: () => setRetry((value) => value + 1),
    player: {
      ref: audio,
      src: source ?? undefined,
      onPlaying: () => setPlaying(source ?? undefined),
      onPause: () => setPlaying(undefined),
      onEnded: () => setPlaying(undefined),
      onWaiting: () => setPlaying(undefined),
      onError: () => setClip({ key }),
    },
  };
}
