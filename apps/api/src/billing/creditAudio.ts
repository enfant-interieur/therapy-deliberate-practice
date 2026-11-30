import {
  CREDIT_AUDIO_SAMPLE_RATE,
  CREDIT_MAX_AUDIO_SECONDS,
} from "@deliberate/shared";

const WAV_HEADER_BYTES = 44;
const MAX_SAMPLES = CREDIT_AUDIO_SAMPLE_RATE * CREDIT_MAX_AUDIO_SECONDS;
const MAX_ENCODED_BYTES =
  Math.ceil((WAV_HEADER_BYTES + 2 * MAX_SAMPLES) / 3) * 4;

export const countCreditAudioSamples = (
  audio: string,
  mime: string | undefined,
): number | null => {
  if (
    mime !== "audio/wav" ||
    audio.length > MAX_ENCODED_BYTES ||
    audio.length % 4 !== 0
  )
    return null;
  let decoded: string;
  try {
    decoded = atob(audio);
  } catch {
    return null;
  }
  const header = Uint8Array.from(
    decoded.slice(0, WAV_HEADER_BYTES),
    (character) => character.charCodeAt(0),
  );
  if (
    header.length !== WAV_HEADER_BYTES ||
    (decoded.length - WAV_HEADER_BYTES) % 2 !== 0
  )
    return null;
  const samples = (decoded.length - WAV_HEADER_BYTES) / 2;
  const view = new DataView(header.buffer);
  if (
    samples < 1 ||
    samples > MAX_SAMPLES ||
    decoded.slice(0, 4) !== "RIFF" ||
    decoded.slice(8, 16) !== "WAVEfmt " ||
    decoded.slice(36, 40) !== "data" ||
    view.getUint32(4, true) !== decoded.length - 8 ||
    view.getUint32(16, true) !== 16 ||
    view.getUint16(20, true) !== 1 ||
    view.getUint16(22, true) !== 1 ||
    view.getUint32(24, true) !== CREDIT_AUDIO_SAMPLE_RATE ||
    view.getUint32(28, true) !== CREDIT_AUDIO_SAMPLE_RATE * 2 ||
    view.getUint16(32, true) !== 2 ||
    view.getUint16(34, true) !== 16 ||
    view.getUint32(40, true) !== samples * 2
  )
    return null;
  return samples;
};

export const digestCreditResponse = async (response: string) => {
  const encoded = new TextEncoder().encode(response);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
};
