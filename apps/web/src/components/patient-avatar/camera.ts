import type { Group, PerspectiveCamera } from "three";
import optics from "./optics.json";
export const framings = ["wide", "medium", "close", "dialogue"] as const;
export type Framing = (typeof framings)[number];

const { width, height, focal, distance, left, horizon, eye } = optics;
export function cameraGate(
  view: Framing,
  aspect: number,
  subjectX: number,
  accompanied = false,
) {
  // Crop from the original optical centre, keeping verticals straight. On
  // narrow displays slide the gate towards the subject before losing either
  // foot. The close gate is centred on the actor even on the higher log.
  // The near foliage and distant mountains separate by up to 21 source
  // pixels during a horizontal slide. Keep that margin on *both* sides.
  const edge = 24;
  const h =
    view === "wide"
      ? Math.min(height - 26, (width - 2 * edge) / aspect)
      : view === "medium"
        ? 637
        : view === "dialogue"
          ? 720
          : accompanied
            ? 342
            : 312;
  const w = aspect * h;
  const head = width / 2 + ((subjectX - 0.018 - left) * focal) / distance;
  const lead = view === "wide" ? 0.137 : view === "medium" ? 0.095 : 0.087;
  // Leave room for the listener in a two-shot. In a close-up keep a little
  // looking room in front of the patient's eyes.
  const goal = accompanied
    ? Math.max(
        head + 163 - w / 2,
        head - w * (view === "close" ? 0.123 : 0.254),
      )
    : head - w * lead;
  const centerX = Math.max(w / 2 + edge, Math.min(width - w / 2 - edge, goal));
  const centerY =
    view === "wide"
      ? height * 0.5 + 2
      : view === "medium"
        ? 333
        : view === "dialogue"
          ? 379
          : accompanied
            ? // In the office the measured eye lines sit on rows 164–178.
              // Leave roughly a tenth of the frame above the hair.
              211
            : 200;
  return { w, h, centerX, centerY };
}
// Anchor the dolly at the eyes. A real translation separates the foreground
// shoulder from the distant wall. Lens shift holds the eye line in place.
// The move settles once, with no looping camera drift during a longer cue.
export function dialogueDolly(time: number, actor: Group) {
  const t = Math.min(1, Math.max(0, time / 8.4));
  const eased = t * t * (3 - 2 * t);
  const dx = 0.027 * eased;
  const dy = 0.006 * eased;
  const push = 0.156 * eased;
  const s = actor.scale.x;
  const x = actor.position.x - 0.018 * s - left;
  const y = actor.position.y + 0.133 * s - eye;
  const focus = distance - actor.position.z - 0.071 * s;
  const depth = focus - push;
  return {
    dx,
    dy,
    push,
    depth,
    shiftX: focal * ((x - dx) / depth - x / focus),
    shiftY: focal * (y / focus - (y - dy) / depth),
  };
}

export function framePatient(
  camera: PerspectiveCamera,
  actor: Group,
  view: Framing,
  aspect: number,
  pan: number,
  tilt: number,
  accompanied = false,
  time = 0,
  directed = false,
) {
  const { w, h, centerX, centerY } = cameraGate(
    view,
    aspect,
    actor.position.x,
    accompanied,
  );
  // The establishing frame protects the feet. After an edit the dolly
  // starts at rest, with the same optical centre as the fixed camera.
  const move = view === "dialogue" || (directed && view !== "wide");
  const slide = dialogueDolly(move ? time : 0, actor);
  camera.position.set(
    left + pan + slide.dx,
    eye + tilt + slide.dy,
    distance - slide.push,
  );
  camera.fov = (Math.atan(h / (2 * focal)) * 360) / Math.PI;
  // A short straight dolly with lens shift keeps the conversation partner
  // still while foreground foliage, armrests and background separate.
  camera.setViewOffset(
    w,
    h,
    centerX - width / 2 + slide.shiftX - (pan * focal) / slide.depth,
    centerY - horizon + slide.shiftY + (tilt * focal) / slide.depth,
    w,
    h,
  );
}

// Match the original 24% move per 30 Hz frame, including on a slow GPU.
// The first step after an idle period must be gentle, and the last step must
// reach the target exactly so the frame scheduler can go back to sleep.
export function cameraFollow() {
  let pan = 0,
    tilt = 0,
    horizontal = 0,
    vertical = 0;
  let previous: number | undefined;
  const moving = () => pan !== horizontal || tilt !== vertical;
  const ease = (from: number, to: number, remaining: number) => {
    const delta = (from - to) * remaining;
    return Math.abs(delta) < 0.0003 ? to : to + delta;
  };
  return {
    moving,
    aim(x: number, y: number) {
      horizontal = Math.max(-0.038, Math.min(0.038, x * 0.076));
      vertical = Math.max(-0.015, Math.min(0.015, y * 0.03));
      if (!moving()) previous = undefined;
    },
    advance(now: number) {
      if (moving()) {
        const frames =
          previous === undefined ? 1 : Math.max(0, (now - previous) * 0.03);
        const remaining = 0.76 ** frames;
        pan = ease(pan, horizontal, remaining);
        tilt = ease(tilt, vertical, remaining);
        previous = moving() ? now : undefined;
      }
      return { pan, tilt };
    },
  };
}
