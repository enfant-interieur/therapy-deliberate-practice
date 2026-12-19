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
          : 403;
  const w = aspect * h;
  const head = width / 2 + ((subjectX - 0.018 - left) * focal) / distance;
  const lead = view === "wide" ? 0.137 : view === "medium" ? 0.095 : 0.063;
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
          : 219;
  return { w, h, centerX, centerY };
}
export function framePatient(
  camera: PerspectiveCamera,
  actor: Group,
  view: Framing,
  aspect: number,
  pan: number,
  tilt: number,
  accompanied = false,
) {
  const { w, h, centerX, centerY } = cameraGate(
    view,
    aspect,
    actor.position.x,
    accompanied,
  );
  const focus = distance - actor.position.z;
  camera.position.set(left + pan, eye + tilt, distance);
  camera.fov = (Math.atan(h / (2 * focal)) * 360) / Math.PI;
  // A short straight dolly with lens shift keeps the conversation partner
  // still while foreground foliage, armrests and background separate.
  camera.setViewOffset(
    w,
    h,
    centerX - width / 2 - (pan * focal) / focus,
    centerY - horizon + (tilt * focal) / focus,
    w,
    h,
  );
}
