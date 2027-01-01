import { useActivity } from "../../progress/activity";
import { useEffect, useRef, useState, type RefObject } from "react";
import { loadPatientModel } from "./assets";
import { rememberCharacter, savedCharacter, type Character } from "./cast";
import type { PatientScene } from "./patientScene";
import { useBackdrop } from "./useBackdrop";

type View = "portrait" | "unavailable" | "loading" | "ready";

// A replacement is transactional. Keep the last usable model (or still)
// and the associated preference until its successor has decoded.
export function usePatientCast(
  scene: RefObject<PatientScene | null>,
  view: View,
  dialogue: boolean,
) {
  const earn = useActivity();
  const [current, setCurrent] = useState(savedCharacter);
  const initial = useRef(current);
  const [pending, setPending] = useState<Character>();
  const [failed, setFailed] = useState<Character>();
  const change = useRef<AbortController | null>(null);
  const still = view === "portrait" || view === "unavailable";
  const picker = useBackdrop(
    still,
    dialogue,
    still ? (pending ?? current) : "violet",
  );
  const stillImage =
    still && picker.backdrop && !picker.backdrop.seat
      ? picker.backdrop.person
      : undefined;
  const missing = still ? picker.failedPerson : undefined;

  useEffect(() => {
    if (!pending) return;
    function commit(id: Character) {
      initial.current = id;
      rememberCharacter(id);
      earn("speaker");
      setCurrent(id);
      setPending(undefined);
      setFailed(undefined);
    }
    function reject() {
      setFailed(pending);
      setPending(undefined);
    }
    if (still) {
      if (stillImage === pending) commit(pending);
      else if (missing === pending) reject();
      return;
    }
    const target = scene.current;
    if (view !== "ready" || !target) return;
    const task = new AbortController();
    change.current = task;
    const timer = window.setTimeout(() => {
      if (task.signal.aborted) return;
      task.abort();
      reject();
    }, 15000);
    void loadPatientModel(task.signal, pending)
      .then((bytes) => target.replaceSpeaker(bytes, task.signal))
      .then(() => {
        if (!task.signal.aborted) commit(pending);
      })
      .catch(() => {
        if (!task.signal.aborted) reject();
      })
      .finally(() => clearTimeout(timer));
    return () => {
      clearTimeout(timer);
      task.abort();
      change.current = null;
    };
  }, [pending, view, scene, still, stillImage, missing, earn]);

  const cast = {
    current: stillImage ?? current,
    pending,
    failed,
    choose(id: Character) {
      change.current?.abort();
      setFailed(undefined);
      setPending(id === initial.current ? undefined : id);
    },
  };
  return { initial, picker, cast };
}
