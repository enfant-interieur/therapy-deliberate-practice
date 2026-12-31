import { shapes, step, type Track } from "./articulation";
import { motionData } from "./rehearsalClip";
export { motionOwner } from "./rehearsalClip";

export function readRecordedMotion(
  source: ArrayBuffer | Blob,
  duration: number,
): Track | undefined {
  if (!Number.isFinite(duration) || duration <= 0 || duration > 16) return;
  const data = motionData(source);
  if (!data) return;
  const frames = data.length / (1 + shapes.length);
  if (
    !Number.isInteger(frames) ||
    frames <= 0 ||
    Math.abs(frames * step - duration) > 0.12
  )
    return;
  return {
    levels: Float32Array.from(data.subarray(0, frames), (v) => v / 127),
    poses: Float32Array.from(data.subarray(frames), (v) => v / 127),
  };
}
