import { useEffect, useRef, useState } from "react";
import {
  asSceneUrl,
  rememberEnvironment,
  useEnvironment,
  type Backdrop,
  type Environment,
} from "./environments";
type Still = { id: Environment; image: HTMLImageElement; seat?: undefined };

export function useBackdrop(still: boolean, dialogue = false) {
  const preference = useEnvironment();
  const [backdrop, setBackdrop] = useState<Backdrop | Still>();
  const [request, setRequest] = useState(() => ({
    id: preference?.id ?? "office",
  }));
  const [failed, setFailed] = useState<Environment>();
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
      ? !backdrop.seat
      : !!backdrop.seat && Boolean(backdrop.guide) === listener);
  useEffect(() => {
    setFailed(undefined);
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
        img.src = asSceneUrl(id, type);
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
      setFailed(id);
    };
    const timer = window.setTimeout(fail, 10000);
    void Promise.resolve()
      .then(async () => {
        if (!active) return;
        const next = still
          ? { id, image: await load("still") }
          : await Promise.all([
              reuse?.image ?? load("room"),
              reuse?.seat ?? load("seat"),
              listener ? load("guide") : undefined,
            ]).then(([image, seat, guide]) => ({ id, image, seat, guide }));
        if (!active) return;
        cancel();
        setBackdrop(next);
        rememberEnvironment(id, matchRef.current);
      })
      .catch(fail);
    return cancel;
  }, [request, current, still, listener, reuse]);
  return {
    backdrop,
    requested: request.id,
    loading: !failed && !current,
    failed,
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
