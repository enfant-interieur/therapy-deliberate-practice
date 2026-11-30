import {
  CREDIT_AUDIO_SAMPLE_RATE,
  CREDIT_MAX_AUDIO_SECONDS,
} from "@deliberate/shared";

const writeLabel = (view: DataView, offset: number, label: string) => {
  for (let index = 0; index < label.length; index += 1) {
    view.setUint8(offset + index, label.charCodeAt(index));
  }
};

export const prepareCreditRecording = async (blob: Blob): Promise<Blob> => {
  const context = new AudioContext();
  let buffer: AudioBuffer;
  try {
    buffer = await context.decodeAudioData(await blob.arrayBuffer());
  } finally {
    await context.close();
  }
  if (!buffer.length || buffer.duration > CREDIT_MAX_AUDIO_SECONDS) {
    throw new RangeError();
  }
  const sampleCount = Math.ceil(buffer.duration * CREDIT_AUDIO_SAMPLE_RATE);
  const converted = new OfflineAudioContext(
    1,
    sampleCount,
    CREDIT_AUDIO_SAMPLE_RATE,
  );
  const source = converted.createBufferSource();
  source.buffer = buffer;
  source.connect(converted.destination);
  source.start();
  const mono = (await converted.startRendering()).getChannelData(0);
  const bytes = new ArrayBuffer(44 + mono.length * 2);
  const view = new DataView(bytes);
  writeLabel(view, 0, "RIFF");
  view.setUint32(4, bytes.byteLength - 8, true);
  writeLabel(view, 8, "WAVE");
  writeLabel(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, CREDIT_AUDIO_SAMPLE_RATE, true);
  view.setUint32(28, CREDIT_AUDIO_SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeLabel(view, 36, "data");
  view.setUint32(40, mono.length * 2, true);
  for (let index = 0; index < mono.length; index += 1) {
    const amplitude = Math.max(-1, Math.min(1, mono[index]));
    view.setInt16(
      44 + index * 2,
      Math.round(amplitude * (amplitude < 0 ? 32768 : 32767)),
      true,
    );
  }
  return new Blob([bytes], { type: "audio/wav" });
};

export const creditRequestFingerprint = async (
  itemId: string,
  inputMode: "audio" | "typed",
  answer: string,
  rateVersion: string,
  maximum: number,
) => {
  const bytes = new TextEncoder().encode(
    JSON.stringify([itemId, inputMode, answer, rateVersion, maximum]),
  );
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
};
