import { bandCount, acousticScores, melSpectrum } from "./speechFeatures";
import { speechGestures, type Gesture } from "./speechGestures";
import { speechHints, type Cue, type Hint } from "./speechHints";

export const rate = 16000;
export const step = 0.01;
const hop = rate * step;
const size = 512;
const windowLength = 400;
const hann = Float32Array.from(
  { length: windowLength },
  (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (windowLength - 1)),
);
const cos = Float32Array.from({ length: size / 2 }, (_, i) =>
  Math.cos((2 * Math.PI * i) / size),
);
const sin = Float32Array.from(
  { length: size / 2 },
  (_, i) => -Math.sin((2 * Math.PI * i) / size),
);
const reverse = Uint16Array.from({ length: size }, (_, i) => {
  let n = 0;
  for (let j = 0; j < 9; j++) n = (n << 1) | ((i >> j) & 1);
  return n;
});

export const shapes = [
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
  "TH",
  "L",
  "kk",
] as const;
export type Shape = (typeof shapes)[number];
type Lips = Record<Shape, number>;
export type Articulation = {
  lips: Lips;
  emphasis: number;
  lift: number;
  phrase: number;
  gesture?: Gesture;
};
export type Timeline = (time: number) => Articulation | undefined;
export type Samples = Pick<
  AudioBuffer,
  "getChannelData" | "length" | "numberOfChannels"
>;
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const empty = (): Lips => ({
  PP: 0,
  O: 0,
  U: 0,
  aa: 0,
  E: 0,
  I: 0,
  FF: 0,
  SS: 0,
  CH: 0,
  DD: 0,
  RR: 0,
  TH: 0,
  L: 0,
  kk: 0,
});

// Keep the louder channel instead of cancelling stereo signals in antiphase.
export function measureFrames(buffer: Samples) {
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
    buffer.getChannelData(i),
  );
  const volume = new Float32Array(Math.ceil(buffer.length / hop));
  const strongest = new Uint8Array(volume.length);
  for (let i = 0; i < volume.length; i++) {
    const start = i * hop,
      end = Math.min(start + hop, buffer.length);
    for (let c = 0; c < channels.length; c++) {
      let sum = 0;
      for (let j = start; j < end; j++) sum += channels[c][j] ** 2;
      const rms = Math.sqrt(sum / (end - start));
      if (Number.isFinite(rms) && rms > volume[i]) {
        volume[i] = rms;
        strongest[i] = c;
      }
    }
  }
  const levels = volume.slice().sort();
  const ceiling = Math.max(
    0.012,
    levels[Math.floor(levels.length * 0.96)] ?? 0,
  );
  const floor = Math.max(
    0.0015,
    ceiling * 0.021,
    Math.min(
      ceiling * 0.14,
      (levels[Math.floor(levels.length * 0.08)] ?? 0) * 1.75,
    ),
  );
  return { volume, strongest, ceiling, floor };
}

function spectrumReader(ceiling: number, features?: Float32Array) {
  const re = new Float32Array(size),
    im = new Float32Array(size);
  function band(lo: number, hi: number) {
    let power = 0;
    for (let j = lo; j < hi; j++) power += re[j] ** 2 + im[j] ** 2;
    return power;
  }
  return (pcm: Float32Array, frame: number, level: number) => {
    re.fill(0);
    im.fill(0);
    const offset = frame * hop + (hop - windowLength) / 2;
    for (let i = 0; i < windowLength; i++)
      re[reverse[i]] = (pcm[offset + i] ?? 0) * hann[i];
    for (let width = 1; width < size; width *= 2) {
      const skip = size / (width * 2);
      for (let b = 0; b < size; b += width * 2) {
        for (let j = 0; j < width; j++) {
          const a = b + j,
            r = a + width,
            k = j * skip;
          const x = re[r] * cos[k] - im[r] * sin[k],
            y = re[r] * sin[k] + im[r] * cos[k];
          re[r] = re[a] - x;
          im[r] = im[a] - y;
          re[a] += x;
          im[a] += y;
        }
      }
    }
    if (features && !(frame & 1))
      melSpectrum(features, (frame >> 1) * bandCount, re, im, ceiling);
    // 31.25 Hz bins. Separate the low murmur of a closure from the
    // resonances of an open vowel and the high noise of consonants.
    const bass = band(2, 12),
      low = band(12, 20),
      mid = band(20, 32);
    const back = band(32, 52),
      high = band(52, 101),
      air = band(101, 183),
      hiss = band(183, 256);
    const total = bass + low + mid + back + high + air + hiss + 1e-9;
    const tilted =
      bass * 0.038 + low * 0.28 + mid + back * 2.6 + high * 6 + 1e-9;
    const friction = clamp(((air + hiss) / total - 0.065) * 3.8);
    const closure =
      clamp((bass / total - 0.89) * 10) *
      (1 - clamp(((high + air + hiss) / total) * 90));
    const voice = (1 - closure) * (1 - friction);
    const spread = clamp((8.2 * high) / tilted);
    const open = clamp((5.5 * back + 0.18 * mid) / tilted);
    const round = clamp((low * 0.5 + mid * 1.28) / tilted);
    const sharp = clamp((2.4 * hiss) / (air + hiss + 1e-9));
    const front = clamp((2.25 * (mid + back * 2.6)) / tilted);
    const soft = clamp((0.54 - level) * 2.5);
    const vowel = voice * (1 - spread);
    const lips = empty();
    lips.PP = closure;
    lips.aa = vowel * open * (0.57 + 0.43 * level);
    lips.O = vowel * round * (1 - 0.76 * open);
    lips.U = vowel * (1 - open) * (1 - 0.68 * round);
    lips.I = voice * spread * (1 - 0.77 * front);
    lips.E = voice * spread * front;
    lips.SS = friction * sharp * (1 - 0.8 * soft);
    lips.CH = friction * (1 - sharp) * (1 - 0.8 * soft);
    lips.FF = friction * soft * 0.8;
    lips.DD = voice * front * (1 - level) * 0.5;
    lips.RR = vowel * open * (1 - level) * 0.41;
    return lips;
  };
}

const vowel = (shape: Hint) => ["aa", "E", "I", "O", "U"].includes(shape);
const duration = (shape: Hint) =>
  shape === "pause"
    ? 5
    : vowel(shape)
      ? 11
      : shape === "DD" || shape === "kk"
        ? 5
        : 7;

// A bounded monotonic alignment. Pauses do not consume vowel time. For
// each cue, choose boundaries jointly from spectral fit and duration cost,
// retaining only a narrow band of candidate end times around the prior.
function align(hints: Hint[], levels: Float32Array, keys: Lips[]) {
  const assignment: (Hint | undefined)[] = [];
  if (!hints.length) return assignment;
  const frames: number[] = [];
  let gap = 0;
  for (let i = 0; i < levels.length; i++) {
    if (levels[i] > 0) {
      if (frames.length)
        for (let j = Math.min(6, gap); j > 0; j--) frames.push(i - j);
      frames.push(i);
      gap = 0;
    } else gap++;
  }
  const expected = hints.reduce((sum, h) => sum + duration(h), 0);
  const pace = frames.length / expected;
  if (pace < 0.34 || pace > 2.9) return assignment;
  const radius = 52;
  const count = frames.length;
  const paths: { first: number; spans: Uint8Array }[] = [];
  let prev = new Float32Array([0]),
    from = 0,
    aim = 0;
  for (const h of hints) {
    const length = duration(h) * pace;
    aim += length;
    const first = Math.max(1, Math.round(aim) - radius);
    const last = Math.min(count, Math.round(aim) + radius);
    const costs = new Float32Array(last - first + 1).fill(Infinity);
    const spans = new Uint8Array(costs.length);
    const evidence = new Float32Array(last - from + 1);
    for (let k = from; k < last; k++) {
      const i = frames[k],
        l = keys[i],
        level = levels[i];
      const noise = l.FF + l.SS + l.CH;
      let fit: number;
      if (h === "pause") fit = 1 - clamp(level * 3.4);
      else if (h === "PP") fit = Math.max(l.PP, 1 - clamp(level * 2.3));
      else if (!level) fit = 0;
      else if (vowel(h))
        fit = 0.55 * l[h] + 0.45 * level * (1 - l.PP) * (1 - noise);
      else if (h === "FF" || h === "SS" || h === "CH" || h === "TH")
        fit = 0.56 * noise + 0.33 * l[h] + 0.11 * (1 - level);
      else fit = 0.49 * (1 - level) + 0.26 * l[h] + 0.25 * (1 - noise);
      evidence[k + 1 - from] = evidence[k - from] + 1 - clamp(fit);
    }
    for (let end = first; end <= last; end++) {
      const minStart = Math.max(from, end - Math.ceil(length * 2.5));
      const maxStart = Math.min(from + prev.length - 1, end - 1);
      for (let start = minStart; start <= maxStart; start++) {
        const span = end - start;
        const cost =
          prev[start - from] +
          evidence[end - from] -
          evidence[start - from] +
          1.55 * ((span - length) / length) ** 2;
        if (cost < costs[end - first]) {
          costs[end - first] = cost;
          spans[end - first] = span;
        }
      }
    }
    paths.push({ first, spans });
    prev = costs;
    from = first;
  }
  let k = count;
  for (let j = hints.length - 1; j >= 0; j--) {
    const row = paths[j];
    const span = row.spans[k - row.first];
    if (!span) return [];
    for (let s = 0; s < span; s++) assignment[frames[--k]] = hints[j];
  }
  return assignment;
}

// Fuse a short acoustic context with spectral evidence. A neutral estimate
// or an uncertain noisy sound leaves most of the physical baseline intact.
// Vowel resonance and emphasis still come from the actual recording.
function refine(keys: Lips[], levels: Float32Array, scores: Float32Array) {
  const classes = shapes.length + 1;
  for (let i = 0; i < keys.length; i++) {
    if (!levels[i]) continue;
    const first = (i >> 1) * classes;
    const next =
      i % 2 && first + classes < scores.length ? first + classes : first;
    const score = (k: number) => (scores[first + k] + scores[next + k]) * 0.5;
    let peak = 0;
    for (let j = 1; j < classes; j++) peak = Math.max(peak, score(j));
    const mass = 1 - score(0);
    const mix = 0.84 * clamp((peak - 0.07) / 0.49) * clamp(mass * 1.4);
    if (!mix) continue;
    const lips = keys[i];
    for (let j = 0; j < shapes.length; j++) {
      const k = shapes[j];
      lips[k] += (score(j + 1) / mass - lips[k]) * mix;
    }
  }
}

export type Track = { levels: Float32Array; poses: Float32Array };
export async function buildTrack(
  buffer: Samples,
  frames: ReturnType<typeof measureFrames>,
  valid: () => boolean,
  cue?: Cue,
): Promise<Track | undefined> {
  const { volume, ceiling, floor, strongest } = frames;
  const levels = new Float32Array(volume.length);
  const poses = new Float32Array(volume.length * shapes.length);
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
    buffer.getChannelData(i),
  );
  const keys: Lips[] = [];
  const phones = speechHints(cue);
  const features =
    phones.length >= 3 && levels.length >= 35
      ? new Float32Array(Math.ceil(levels.length / 2) * bandCount)
      : undefined;
  const read = spectrumReader(ceiling, features);
  let since = performance.now();
  for (let i = 0; i < volume.length; i++) {
    if ((i & 31) === 0 && performance.now() - since > 6) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      since = performance.now();
    }
    if (!valid()) return;
    levels[i] = Math.sqrt(clamp((volume[i] - floor) / (ceiling - floor)));
    // Keep the same 20 ms grid across pauses and partial last frames.
    const readSpectrum =
      levels[i] > 0 || (features !== undefined && (i & 1) === 0);
    const k = readSpectrum
      ? read(channels[strongest[i]], i, levels[i])
      : undefined;
    keys.push(levels[i] && k ? k : empty());
  }
  if (features) {
    const scores = await acousticScores(features, valid);
    if (!valid()) return;
    if (scores) refine(keys, levels, scores);
  }
  const hints = align(phones, levels, keys);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i],
      level = levels[i],
      hint = hints[i];
    if (!level) {
      // A stop can be silent while the tongue is against the palate.
      // Bridge only very short gaps, never a pause or the ends of a clip.
      if (hint && hint !== "pause" && hint !== "PP") {
        let first = i,
          last = i;
        while (first > 0 && !levels[first] && i - first < 8) first--;
        while (last < levels.length - 1 && !levels[last] && last - i < 8)
          last++;
        if (levels[first] && levels[last] && last - first <= 8) {
          const target =
            hint === "kk" || hint === "DD" || hint === "FF" ? hint : "DD";
          poses[i * shapes.length + shapes.indexOf(target)] = 0.24;
        }
      }
      continue;
    }
    if (hint && hint !== "pause") {
      // The same low resonance occurs in /m/, /n/, /ŋ/ and quiet vowels.
      // Only the bilabial needs a seal. Keep the tongue and mandible
      // engaged elsewhere, particularly in a run of voiced consonants.
      if (hint !== "PP" && key.PP > 0) {
        const murmur = key.PP;
        key.PP = 0.035 * murmur;
        key[hint] += (vowel(hint) ? 0.57 : 0.76) * murmur;
        key.U += (vowel(hint) ? 0.395 : 0.205) * murmur;
      }
      const noise = key.FF + key.CH + key.SS;
      const confidence =
        hint === "PP"
          ? Math.max(key.PP, 1 - level, 0.67 * (1 - noise))
          : (1 - key.PP) * (vowel(hint) ? 1 - noise : 0.7 + 0.3 * (1 - level));
      const amount = clamp(confidence * (vowel(hint) ? 0.48 : 0.79));
      for (const k of shapes) key[k] *= 1 - amount;
      key[hint] += amount;
    }
    let sum = 0;
    for (const k of shapes) sum += key[k];
    const strength = Math.max(
      hint === "PP" ? 0.7 : 0,
      Math.min(1, 1.21 * level + 0.12) * clamp(level * 9),
    );
    for (let j = 0; j < shapes.length; j++)
      poses[i * shapes.length + j] =
        (key[shapes[j]] * strength) / Math.max(1, sum);
  }
  return valid() ? { levels, poses } : undefined;
}

export function sampleTrack(
  { levels, poses }: Track,
  mediaDuration = levels.length * step,
): Timeline {
  // Some encoders add a silent tail. Settle before either clock runs out.
  const gesture = speechGestures(
    levels,
    Math.min(mediaDuration, levels.length * step),
  );
  return (time) => {
    if (!(time >= 0 && time < mediaDuration)) return;
    const at = time / step - 0.5,
      center = Math.round(at);
    const lips = empty();
    let emphasis = 0,
      prior = 0;
    // Coarticulation: rounding starts before release, plosives close
    // rapidly and fricatives change faster than the jaw.
    for (let j = 0; j < shapes.length; j++) {
      const k = shapes[j];
      const round = k === "U" || k === "O" || k === "RR";
      const lead = round ? 3.1 : k === "PP" ? 1.7 : 1.25;
      const width = round ? 6.3 : k === "PP" ? 4.25 : vowel(k) ? 5.6 : 4.3;
      let sum = 0,
        value = 0;
      for (let i = Math.floor(at + lead - width); i <= at + lead + width; i++) {
        const w = clamp(1 - Math.abs(i - at - lead) / width);
        sum += w;
        if (i >= 0 && i < levels.length)
          value += poses[i * shapes.length + j] * w;
      }
      lips[k] = value / sum;
    }
    const pressure = clamp((lips.PP - 0.046) / 0.275);
    const seal = pressure * pressure * (3 - 2 * pressure);
    let total = 0;
    for (const k of shapes) {
      if (k !== "PP") lips[k] *= 1 - seal;
      total += lips[k];
    }
    if (total > 1) for (const k of shapes) lips[k] /= total;
    for (let j = -18; j <= 18; j++) {
      const w = (19 - Math.abs(j)) / 361;
      emphasis += (levels[center + j] ?? 0) * w;
      prior += (levels[center + j - 27] ?? 0) * w;
    }
    // A longer envelope lets posture follow a phrase without tracking
    // every syllable. Leave a small lag for weight transfer at the hips.
    let phrase = 0;
    for (let j = -55; j <= 55; j++) {
      phrase +=
        ((levels[center + j - 9] ?? 0) * (56 - Math.abs(j))) / (56 * 56);
    }
    return {
      lips,
      emphasis,
      lift: Math.max(0, emphasis - prior),
      phrase,
      gesture: gesture(time),
    };
  };
}

export async function articulation(
  buffer: Samples,
  frames: ReturnType<typeof measureFrames>,
  valid: () => boolean,
  cue?: Cue,
) {
  const track = await buildTrack(buffer, frames, valid, cue);
  return track && sampleTrack(track);
}
