import { expect, it } from "vitest";
import model from "./speech-profile.json";
import { acousticScores, bandCount, melSpectrum } from "./speechFeatures";
import { buildTrack, measureFrames, shapes } from "./articulation";

it("uses the rig's label order and bounded temporal filters", () => {
  expect(model.shapes).toEqual(["rest", ...shapes]);
  expect(model.layers.at(-1)?.size).toBe(model.shapes.length);
  let channels = bandCount;
  for (const layer of model.layers) {
    expect(channels % 4).toBe(0);
    expect(layer.width % 2).toBe(1);
    expect(layer.dilation).toBeGreaterThan(0);
    expect(atob(layer.values).length).toBe(channels * layer.width * layer.size);
    expect(atob(layer.scales).length).toBe(layer.size * 4);
    expect(atob(layer.bias).length).toBe(layer.size * 4);
    channels = layer.size;
  }
});

it("normalizes the mel energy to the clip and respects frame offsets", () => {
  const features = new Float32Array(3 * bandCount);
  const real = new Float32Array(512),
    imag = new Float32Array(512);
  real[32] = 2;
  imag[32] = 0.25;
  melSpectrum(features, bandCount, real, imag, 0.5);
  real[32] *= 2;
  imag[32] *= 2;
  melSpectrum(features, bandCount * 2, real, imag, 1);
  expect(features.slice(0, bandCount).every((v) => v === 0)).toBe(true);
  const row = features.slice(bandCount, bandCount * 2);
  expect(row).toEqual(features.slice(2 * bandCount));
  expect(row.filter((v) => v > -2.09)).toHaveLength(2);
});

it("returns one normalized distribution for each frame, including short contexts", async () => {
  for (const n of [1, 3, 41]) {
    const input = Float32Array.from({ length: bandCount * n }, (_, i) =>
      Math.sin(0.035 * i),
    );
    const scores = (await acousticScores(input, () => true))!;
    expect(scores.length).toBe(n * model.shapes.length);
    expect(scores.every((v) => v >= 0 && v <= 1)).toBe(true);
    for (let i = 0; i < scores.length; i += model.shapes.length) {
      const row = scores.subarray(i, i + model.shapes.length);
      expect(row.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5);
    }
    expect(await acousticScores(input, () => true)).toEqual(scores);
  }
});

it("stops before returning a stale or partial acoustic estimate", async () => {
  const features = new Float32Array(210 * bandCount);
  let calls = 0;
  expect(await acousticScores(features, () => ++calls < 4)).toBeUndefined();
  expect(calls).toBe(4);
  expect(
    await acousticScores(features.subarray(1), () => true),
  ).toBeUndefined();
  expect(await acousticScores(new Float32Array(0), () => true)).toBeUndefined();
});

it("keeps an odd final frame and lets real pauses override the transcript", async () => {
  const x = Float32Array.from({ length: 324 * 160 + 3 }, (_, i) =>
    i < 16000 || i > 32000 ? 0.15 * Math.sin(i * 0.1) : 0,
  );
  const buffer = {
    length: x.length,
    numberOfChannels: 1,
    getChannelData: () => x,
  };
  const track = await buildTrack(buffer, measureFrames(buffer), () => true, {
    language: "fr",
    text: "Je pensais pouvoir me reposer. Puis mon père est arrivé.",
  });
  expect(track?.levels).toHaveLength(325);
  expect(track?.poses).toHaveLength(325 * shapes.length);
  expect(track?.poses.every((v) => v >= 0 && v <= 1)).toBe(true);
  expect(
    track?.poses
      .slice(124 * shapes.length, 175 * shapes.length)
      .every((v) => v === 0),
  ).toBe(true);
  expect(track?.poses.some((v) => v > 0.05)).toBe(true);
});
