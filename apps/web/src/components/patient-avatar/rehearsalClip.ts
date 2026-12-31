// Only synthetic rehearsal clips enter this map. Let the existing blob URL
// control lifetime and keep only its small, encoded animation data.
const timing = new WeakMap<Blob, Uint8Array>();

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

export function motionData(source: ArrayBuffer | Blob) {
  if (source instanceof Blob) return timing.get(source);
  const bytes = new Uint8Array(source);
  const offset = 20 + motionOwner.length;
  if (
    bytes.length < offset ||
    bytes.length > 160 * 1024 ||
    !matches(bytes, 0, header) ||
    !matches(bytes, 10, "PRIV") ||
    bytes[18] !== 0 ||
    bytes[19] !== 0 ||
    !matches(bytes, 20, motionOwner)
  )
    return;
  const end = 10 + tagSize(bytes, 6);
  if (end <= offset || end >= bytes.length || end !== 20 + tagSize(bytes, 14))
    return;
  const data = bytes.subarray(offset, end);
  if (data.some((v) => v > 127)) return;
  return data;
}

// Capture the tag from the download before WebGL initialization can delay a
// second Blob read. Duration and rig compatibility are checked by the player.
export function rehearsalClip(buffer: ArrayBuffer) {
  const clip = new Blob([buffer], { type: "audio/mpeg" });
  const data = motionData(buffer);
  if (data) timing.set(clip, data.slice());
  return clip;
}
