// The decoder supplies 16 kHz patient audio. Use the same clock as the
// waveform. No transcription, word timing service or second player.
const stride = 320;
const step = 0.02;
const size = 256;
const hann = Float32Array.from(
  { length: size },
  (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1)),
);
const cos = Float32Array.from({ length: size / 2 }, (_, i) =>
  Math.cos((2 * Math.PI * i) / size),
);
const sin = Float32Array.from(
  { length: size / 2 },
  (_, i) => -Math.sin((2 * Math.PI * i) / size),
);
const reverse = Uint8Array.from({ length: size }, (_, i) => {
  let n = 0;
  for (let j = 0; j < 8; j++) n = (n << 1) | ((i >> j) & 1);
  return n;
});

const shapes = [
  "PP",
  "O",
  "U",
  "aa",
  "E",
  "I",
  "FF",
  "SS",
  "CH",
  "DD",
  "RR",
] as const;
export type Shape = (typeof shapes)[number];
type Lips = Record<Shape, number>;
const clamp = (x: number) => Math.max(0, Math.min(1, x));

function spectrumReader() {
  // Reuse scratch memory for a Hann-windowed, radix-2 Fourier transform.
  const re = new Float32Array(size);
  const im = new Float32Array(size);
  const power = (lo: number, hi: number) => {
    let value = 0;
    for (let i = lo; i < hi; i++) value += re[i] * re[i] + im[i] * im[i];
    return value;
  };
  return (samples: Float32Array, start: number, level: number): Lips => {
    im.fill(0);
    for (let i = 0; i < size; i++)
      re[reverse[i]] = (samples[start + i + 32] ?? 0) * hann[i];
    for (let half = 1; half < size; half *= 2) {
      const skip = size / (2 * half);
      for (let b = 0; b < size; b += half * 2) {
        for (let j = 0; j < half; j++) {
          const l = b + j,
            r = l + half,
            w = j * skip;
          const x = re[r] * cos[w] - im[r] * sin[w];
          const y = re[r] * sin[w] + im[r] * cos[w];
          re[r] = re[l] - x;
          im[r] = im[l] - y;
          re[l] += x;
          im[l] += y;
        }
      }
    }
    // Bins are 62.5 Hz apart. Use relative band energy to blend shapes.
    // Strong low fundamentals alone should not swing the jaw open.
    const low = power(1, 6),
      back = power(6, 10),
      open = power(10, 16);
    const middle = power(16, 26),
      front = power(26, 51),
      air = power(51, 100),
      hiss = power(100, 128);
    const sum = low + back + open + middle + front + air + hiss + 1e-10;
    const noise = clamp(2.2 * ((air + hiss) / sum - 0.09));
    // Compensate for the spectral tilt of voiced speech. A speaker's
    // fundamental can otherwise drown out both higher vowel resonances.
    // Keep the original spectrum for closure and fricative detection.
    const tilted =
      0.04 * low + 0.25 * back + open + 2.4 * middle + 7 * front + 1e-10;
    const closed =
      clamp((low / sum - 0.9) / 0.093) *
      (1 - clamp(((front + air + hiss) / sum) * 74));
    const spread = clamp((1.72 * 7 * front) / tilted);
    const wide = clamp((2.2 * 2.4 * middle + 0.32 * open) / tilted);
    const round = clamp(((0.25 * back + open) / tilted) * 1.35);
    const voice = (1 - noise) * (1 - closed);
    const vowel = voice * (1 - spread);
    const forward = clamp(((open + middle * 2.4) / tilted) * 1.8);
    const sharp = clamp((hiss / (air + hiss + 1e-10)) * 2.5);
    const soft = clamp((0.48 - level) * 3);
    return {
      PP: closed,
      O: vowel * round * (1 - wide * 0.5),
      U: vowel * (1 - wide) * (1 - round * 0.6),
      aa: vowel * wide * level,
      E: voice * spread * (0.36 + 0.64 * forward),
      I: voice * spread * (1 - forward) * 0.64,
      FF: noise * soft * 0.7,
      SS: noise * sharp * (1 - soft * 0.7),
      CH: noise * (1 - sharp) * (1 - soft * 0.7),
      DD: voice * forward * (1 - level) * 0.48,
      RR: vowel * wide * (1 - level) * 0.52,
    };
  };
}

export type Articulation = { lips: Lips; emphasis: number; lift: number };
export type Timeline = (time: number) => Articulation | undefined;

export function measureFrames(
  buffer: Pick<AudioBuffer, "getChannelData" | "length" | "numberOfChannels">,
) {
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
    buffer.getChannelData(i),
  );
  const volume = new Float32Array(Math.ceil(buffer.length / stride));
  const strongest = new Uint8Array(volume.length);

  for (let i = 0; i < volume.length; i++) {
    const start = i * stride;
    const end = Math.min(buffer.length, start + stride);
    for (let c = 0; c < channels.length; c++) {
      let sum = 0;
      const samples = channels[c];
      for (let j = start; j < end; j++) sum += samples[j] * samples[j];
      const rms = Math.sqrt(sum / (end - start));
      if (rms > volume[i]) {
        volume[i] = rms;
        strongest[i] = c;
      }
    }
  }
  const ceiling = Math.max(
    0.035,
    volume.slice().sort()[Math.floor(volume.length * 0.96)],
  );
  const floor = Math.max(0.004, ceiling * 0.045);
  return { volume, strongest, ceiling, floor };
}

export async function articulation(
  buffer: Pick<AudioBuffer, "getChannelData" | "length" | "numberOfChannels">,
  frames: ReturnType<typeof measureFrames>,
  valid: () => boolean,
): Promise<Timeline | undefined> {
  const read = spectrumReader();
  const { volume, strongest, ceiling, floor } = frames;
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
    buffer.getChannelData(i),
  );
  const keys: Lips[] = [];
  let since = performance.now();
  for (let i = 0; i < volume.length; i++) {
    if ((i & 15) === 0 && performance.now() - since > 5) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      since = performance.now();
    }
    if (!valid()) return;
    const level = Math.sqrt(clamp((volume[i] - floor) / (ceiling - floor)));
    volume[i] = level;
    const lips = read(channels[strongest[i]], i * stride, level);
    for (const key of shapes) lips[key] *= level;
    keys.push(lips);
  }
  return sampleTimeline(keys, volume);
}

// A short anticipatory transition between neighbouring articulations. Sample
// by absolute media time, including after a dropped video frame or a seek.
function sampleTimeline(keys: Lips[], volume: Float32Array): Timeline {
  return (time) => {
    if (!(time >= 0 && time < keys.length * step)) return;
    const at = time / step + 0.35;
    const center = Math.round(at);
    const lips = {} as Lips;
    for (const key of shapes) lips[key] = 0;
    let total = 0,
      emphasis = 0,
      preceding = 0;
    for (let i = center - 3; i <= center + 3; i++) {
      const weight = Math.max(0, 1 - Math.abs(at - i) / 2.35);
      total += weight;
      if (keys[i]) for (const key of shapes) lips[key] += weight * keys[i][key];
    }
    for (const key of shapes) lips[key] /= total;
    // Face and head respond more slowly than the mouth. Contrast each
    // syllable group with the preceding phrase to place the eyebrow lift.
    for (let i = -10; i <= 10; i++) {
      const weight = (11 - Math.abs(i)) / 121;
      emphasis += (volume[center + i] ?? 0) * weight;
      preceding += (volume[center + i - 15] ?? 0) * weight;
    }
    return { lips, emphasis, lift: Math.max(0, emphasis - preceding) };
  };
}
