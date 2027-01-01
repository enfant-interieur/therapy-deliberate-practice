import { createProviderError } from "./providerErrors";
export const SPEECH_RATE = 24_000;
export const LIMIT_BYTES = 6 * 1024 * 1024;
export const TIMEOUT_MS = 45_000;

export type Socket = {
  addEventListener(
    type: string,
    handler: (event: { data?: unknown }) => void,
  ): void;
  removeEventListener(
    type: string,
    handler: (event: { data?: unknown }) => void,
  ): void;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  accept?: () => void;
};
export type SpeechSocketFactory = (
  apiKey: string,
  model: string,
  signal: AbortSignal,
) => Promise<Socket>;

export function pcmToWave(chunks: Uint8Array[]): Uint8Array {
  const length = chunks.reduce((total, chunk) => total + chunk.length, 0);
  if (!length || length > LIMIT_BYTES || length % 2)
    throw createProviderError("invalid_speech_audio");
  const bytes = new Uint8Array(44 + length),
    view = new DataView(bytes.buffer);
  const label = (offset: number, text: string) =>
    [...text].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
  label(0, "RIFF");
  view.setUint32(4, length + 36, true);
  label(8, "WAVE");
  label(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SPEECH_RATE, true);
  view.setUint32(28, SPEECH_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  label(36, "data");
  view.setUint32(40, length, true);
  let at = 44;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.length;
  }
  return bytes;
}

export const speechWords = (s: string) =>
  (
    s
      .normalize("NFKC")
      .toLocaleLowerCase()
      .replace(/[’ʼ]/gu, "'")
      .match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu) ?? []
  ).join(" ");

// A Live stream runs before and after the line. Preserve quiet attacks, breaths,
// and the tail of the final syllable. Never shorten an interior pause.
const FRAME = SPEECH_RATE / 100;
export function speechBounds(pcm: Uint8Array) {
  if (pcm.length % 2) throw createProviderError("invalid_speech_audio");
  const view = new DataView(pcm.buffer, pcm.byteOffset, pcm.length);
  let start = -1,
    end = -1;
  for (let i = 0; i < pcm.length; i += 2) {
    if (Math.abs(view.getInt16(i, true)) < 240) continue;
    if (start === -1) start = i;
    end = i + 2;
  }
  return { start, end };
}

export function trimLivePcm(pcm: Uint8Array) {
  const { start, end } = speechBounds(pcm);
  if (start < 0 || end - start < 2 * FRAME * 12)
    throw createProviderError("invalid_speech_audio");
  return pcm.subarray(
    Math.max(0, start - 2 * FRAME * 14),
    end + 2 * FRAME * 23,
  );
}

// A single gain across the entire line keeps breaths and hesitations intact.
// Cap the lift at 8 dB, with at least 2 dB of headroom at the loudest sample.
export function levelNarration(pcm: Uint8Array) {
  if (!pcm.length || pcm.length % 2)
    throw createProviderError("invalid_speech_audio");
  const view = new DataView(pcm.buffer, pcm.byteOffset, pcm.length);
  let peak = 0,
    sum = 0;
  for (let i = 0; i < pcm.length; i += 2) {
    const sample = view.getInt16(i, true) / 32768;
    peak = Math.max(peak, Math.abs(sample));
    sum += sample * sample;
  }
  if (!peak) throw createProviderError("invalid_speech_audio");
  const rms = Math.sqrt(sum / (pcm.length / 2));
  const gain = Math.min(
    10 ** (8 / 20),
    10 ** (-2 / 20) / peak,
    10 ** (-20 / 20) / rms,
  );
  for (let i = 0; i < pcm.length; i += 2)
    view.setInt16(i, Math.round(view.getInt16(i, true) * gain), true);
  return pcm;
}
