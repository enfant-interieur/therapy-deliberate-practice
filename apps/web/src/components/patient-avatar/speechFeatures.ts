// The 25 ms FFT is shared with the acoustic baseline. Keep one mel spectrum
// every 20 ms. There is no second audio decode or upload.
import model from "./speech-profile.json";

export const bandCount = model.bands;
const edges = Float64Array.from({ length: bandCount + 2 }, (_, i) => {
  const a = Math.log1p(55 / 700),
    b = Math.log1p(7800 / 700);
  return (Math.expm1(a + ((b - a) * i) / (bandCount + 1)) * 700 * 512) / 16000;
});
const filters = Array.from({ length: bandCount }, (_, i) => {
  const a = edges[i],
    b = edges[i + 1],
    c = edges[i + 2];
  const lo = Math.ceil(a),
    n = Math.ceil(c) - lo;
  const weights = Float32Array.from({ length: n }, (_, k) =>
    Math.max(0, Math.min((k + lo - a) / (b - a), (c - k - lo) / (c - b))),
  );
  return { lo, weights };
});

export function melSpectrum(
  input: Float32Array,
  offset: number,
  real: Float32Array,
  imag: Float32Array,
  ceiling: number,
) {
  const norm = 100 / (ceiling * ceiling);
  for (const { lo, weights } of filters) {
    let value = 0;
    for (let j = 0; j < weights.length; j++) {
      const r = real[lo + j],
        i = imag[lo + j];
      value += weights[j] * (r * r + i * i);
    }
    input[offset++] = Number.isFinite(value)
      ? Math.log1p(value * norm) * 0.25 - 2.1
      : -2.1;
  }
}

function unpack() {
  const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  // Only the signed weights are quantized. The small per-output scales and
  // biases keep full precision. Decode once per worker, never once per frame.
  const floats = (s: string) => {
    const raw = bytes(s);
    const view = new DataView(raw.buffer);
    return Float32Array.from({ length: raw.length / 4 }, (_, i) =>
      view.getFloat32(i * 4, true),
    );
  };
  let channels = bandCount;
  return model.layers.map(({ width, size, dilation, bias, values, scales }) => {
    const scale = floats(scales),
      base = floats(bias);
    const data = new Int8Array(bytes(values).buffer);
    const stride = channels * width;
    if (
      channels % 4 !== 0 ||
      width % 2 === 0 ||
      data.length !== stride * size ||
      scale.length !== size ||
      base.length !== size
    )
      throw Error("speech_profile_invalid");
    const weights = Float32Array.from(
      data,
      (x, i) => x * scale[Math.floor(i / stride)],
    );
    const entry = { channels, size, width, dilation, weights, base };
    channels = size;
    return entry;
  });
}
let network: ReturnType<typeof unpack> | undefined;

// Four short temporal filters followed by a per-step classification.
// In the main-thread fallback yield between blocks for long recordings.
export async function acousticScores(
  input: Float32Array,
  valid: () => boolean,
) {
  if (!valid() || !input.length || input.length % bandCount !== 0) return;
  const layers = (network ??= unpack());
  const frames = input.length / bandCount;
  let since = performance.now();
  let prev = input;
  for (const layer of layers) {
    const { channels, size, width, dilation, weights, base } = layer;
    const next = new Float32Array(size * frames);
    const last = layer === layers[layers.length - 1];
    for (let i = 0; i < frames; i++) {
      if ((i & 31) === 0) {
        if (performance.now() - since > 7) {
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
          since = performance.now();
        }
        if (!valid()) return;
      }
      let weight = 0;
      let peak = -Infinity;
      const start = i * size;
      for (let out = 0; out < size; out++) {
        let sum = base[out];
        for (let k = 0; k < width; k++) {
          const at = i + (k - (width >> 1)) * dilation;
          if (at < 0 || at >= frames) {
            weight += channels;
            continue;
          }
          let p = at * channels;
          const end = p + channels;
          while (p < end) {
            sum +=
              prev[p] * weights[weight] +
              prev[p + 1] * weights[weight + 1] +
              prev[p + 2] * weights[weight + 2] +
              prev[p + 3] * weights[weight + 3];
            weight += 4;
            p += 4;
          }
        }
        next[start + out] = last ? sum : Math.max(0, sum);
        peak = Math.max(peak, sum);
      }
      if (last) {
        let sum = 0;
        for (let j = start; j < start + size; j++)
          sum += next[j] = Math.exp(next[j] - peak);
        for (let j = start; j < start + size; j++) next[j] /= sum;
      }
    }
    prev = next;
  }
  return valid() ? prev : undefined;
}
