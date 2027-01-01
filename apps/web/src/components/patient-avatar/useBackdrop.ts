import { useActivity } from "../../progress/activity";
import { useEffect, useRef, useState } from "react";
import {
  asSceneUrl,
  rememberEnvironment,
  useEnvironment,
  type Backdrop,
  type Environment,
} from "./environments";
import type { Character } from "./cast";
type Still = {
  person: Character;
  id: Environment;
  image: HTMLImageElement;
  seat?: undefined;
};

export function useBackdrop(
  still: boolean,
  dialogue = false,
  person: Character = "violet",
) {
  const earn = useActivity();
  const preference = useEnvironment();
  const [backdrop, setBackdrop] = useState<Backdrop | Still>();
  const [request, setRequest] = useState(() => ({
    id: preference?.id ?? "office",
  }));
  const [failure, setFailure] = useState<{
    id: Environment;
    person?: Character;
  }>();
  const failed = failure?.id;
  const match = preference?.match ?? true;
  const matchRef = useRef(match);
  useEffect(() => {
    matchRef.current = match;
  }, [match]);

  // Commit a location only once all its layers have decoded, or the matching
  // still has arrived. Superseded requests cannot change the room or palette.
  const listener = !still && (request.id === "ritual" || dialogue);
  const reuse =
    backdrop?.id === request.id && backdrop?.seat ? backdrop : undefined;
  const current =
    backdrop?.id === request.id &&
    (still
      ? !backdrop.seat && backdrop.person === person
      : !!backdrop.seat && Boolean(backdrop.guide) === listener);
  useEffect(() => {
    setFailure(undefined);
    if (current) return;
    const id = request.id;
    let active = true;
    const loads: HTMLImageElement[] = [];
    function load(type: "room" | "seat" | "still" | "guide") {
      const img = new Image();
      img.alt = "";
      img.decoding = "async";
      loads.push(img);
      return new Promise<HTMLImageElement>((resolve, reject) => {
        img.onerror = reject;
        img.onload = () =>
          img.naturalWidth > 0
            ? resolve(img)
            : reject(new Error("scene_image_empty"));
        img.src = asSceneUrl(id, type, person);
      });
    }
    const cancel = () => {
      active = false;
      clearTimeout(timer);
      for (const img of loads) {
        img.onload = img.onerror = null;
        if (!img.complete) img.removeAttribute("src");
      }
    };
    const fail = () => {
      if (!active) return;
      cancel();
      setFailure({ id, person: still ? person : undefined });
    };
    const timer = window.setTimeout(fail, 10000);
    void Promise.resolve()
      .then(async () => {
        if (!active) return;
        const next = still
          ? { id, person, image: await load("still") }
          : await Promise.all([
              reuse?.image ?? load("room"),
              reuse?.seat ?? load("seat"),
              listener ? load("guide") : undefined,
            ]).then(([image, seat, guide]) => ({ id, image, seat, guide }));
        if (!active) return;
        cancel();
        if (backdrop && backdrop.id !== id) earn("scene");
        setBackdrop(next);
        rememberEnvironment(id, matchRef.current);
      })
      .catch(fail);
    return cancel;
  }, [request, current, still, listener, reuse, person, earn, backdrop]);
  return {
    backdrop,
    requested: request.id,
    loading: !failed && !current,
    failed,
    failedPerson: failure?.person,
    dialogueFailed:
      !!failed &&
      failed === backdrop?.id &&
      !!backdrop.seat &&
      dialogue &&
      !still &&
      !backdrop.guide,
    choose: (id: Environment) => setRequest({ id }),
  };
}
