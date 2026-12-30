import { shapes, step, type Track } from "./articulation";

// Only our offline exporter writes this fixed, single-frame ID3v2.4 tag.
// The version identifies the 10 ms grid and the exact order of the shapes.
export const motionOwner =
  "https://therapy-deliberate-practice.com/rehearsal/motion/v1\0";
const header = "ID3\x04\x00\x00";
const matches = (bytes: Uint8Array, at: number, expected: string) =>
  Array.from(expected).every((c, i) => bytes[at + i] === c.charCodeAt(0));

function tagSize(bytes: Uint8Array, start: number) {
  let length = 0;
  for (let i = start; i < start + 4; i++) {
    if (bytes[i] > 127) return -1;
    length = length * 128 + bytes[i];
  }
  return length;
}

export function readRecordedMotion(
  buffer: ArrayBuffer,
  duration: number,
): Track | undefined {
  // Invalid or older clips fall back to ordinary audio analysis. A task
  // recording never enters this code path, even if it happens to be MP3.
  const bytes = new Uint8Array(buffer);
  const offset = 20 + motionOwner.length;
  if (
    bytes.length < offset ||
    bytes.length > 160 * 1024 ||
    !Number.isFinite(duration) ||
    duration <= 0 ||
    duration > 16 ||
    !matches(bytes, 0, header) ||
    !matches(bytes, 10, "PRIV") ||
    bytes[18] !== 0 ||
    bytes[19] !== 0 ||
    !matches(bytes, 20, motionOwner)
  )
    return;
  const end = 10 + tagSize(bytes, 6);
  const frames = (end - offset) / (1 + shapes.length);
  if (
    end >= bytes.length ||
    end !== 20 + tagSize(bytes, 14) ||
    !Number.isInteger(frames) ||
    frames <= 0 ||
    Math.abs(frames * step - duration) > 0.12
  )
    return;
  const data = bytes.subarray(offset, end);
  if (data.some((v) => v > 127)) return;
  return {
    levels: Float32Array.from(data.subarray(0, frames), (v) => v / 127),
    poses: Float32Array.from(data.subarray(frames), (v) => v / 127),
  };
}
