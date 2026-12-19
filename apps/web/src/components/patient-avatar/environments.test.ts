import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { environments, asSceneUrl, readPreference } from "./environments";
import { buildScenery, lens } from "./scenery";
import { articulation, measureFrames, shapes, step } from "./articulation";
import { speechHints } from "./speechHints";

afterEach(() => vi.unstubAllGlobals());

it.each(environments)(
  "loads bounded local WebP assets and a solid relief behind the speaker for %s",
  (id) => {
    const limits = { small: 16, room: 512, seat: 288, still: 384 };
    for (const asset of Object.keys(limits) as Array<keyof typeof limits>) {
      const path = asSceneUrl(id, asset);
      expect(path).toMatch(/^\/avatars\/scenes\/[a-z-]+\.webp$/);
      const data = readFileSync(
        new URL("../../../public" + path, import.meta.url),
      );
      expect(data.toString("ascii", 8, 12)).toBe("WEBP");
      expect(data.length).toBeLessThanOrEqual(limits[asset] * 1024);
    }
    const geometry = buildScenery(id);
    const coords = geometry.getAttribute("position");
    const depths = Array.from(
      { length: coords.count },
      (_, i) => lens.distance - coords.getZ(i),
    );
    expect(Math.min(...depths)).toBeGreaterThan(2);
    expect(Math.max(...depths)).toBeLessThan(28);
    expect(Math.max(...depths) - Math.min(...depths)).toBeGreaterThan(1);
    expect(geometry.index!.count / 3).toBeLessThan(13000);
    geometry.dispose();
  },
);

it("never treats stored strings as URLs or unvalidated theme identifiers", () => {
  const saved = vi.fn();
  vi.stubGlobal("localStorage", { getItem: saved });
  for (const item of [
    "{",
    null,
    '{"id":"https://invalid/","match":true}',
    '{"id":"bench","match":"false"}',
  ]) {
    saved.mockReturnValueOnce(item);
    expect(readPreference()).toBeNull();
  }
  saved.mockImplementationOnce(() => {
    throw new Error("denied");
  });
  expect(readPreference()).toBeNull();
  saved.mockReturnValueOnce('{"id":"bench","match":false,"extra":"test"}');
  expect(readPreference()).toEqual({ id: "bench", match: false });
});

it("distinguishes visible English and French sounds and rejects unbounded prompts", () => {
  expect(speechHints({ text: "This. Feel", language: "en-US" })).toEqual([
    "TH",
    "I",
    "SS",
    "pause",
    "FF",
    "I",
    "L",
  ]);
  expect(speechHints({ text: "Je veux, moi", language: "fr-CH" })).toEqual([
    "CH",
    "E",
    "FF",
    "U",
    "pause",
    "PP",
    "U",
    "aa",
  ]);
  expect(speechHints({ text: "Je veux", language: "de" })).toEqual([]);
  expect(speechHints({ text: "I ".repeat(3000), language: "en" })).toEqual([]);
});

it("holds silence on the media clock and does not stretch a phoneme across a long pause", async () => {
  const samples = new Float32Array(48000);
  for (let i = 0; i < 6400; i++) {
    const x = (Math.sin(i * 0.22) + Math.sin(i * 0.61)) * 0.14;
    samples[1600 + i] = samples[39200 + i] = x;
  }
  const pcm = {
    getChannelData: () => samples,
    length: samples.length,
    numberOfChannels: 1,
  };
  const track = await articulation(pcm, measureFrames(pcm), () => true, {
    text: "feel. this",
    language: "en",
  });
  expect(track).toBeDefined();
  let th = 0,
    lateral = 0;
  for (let i = 0; i < 300; i++) {
    const lips = track!(i * step)!.lips;
    const sum = shapes.reduce((n, k) => n + lips[k], 0);
    expect(sum).toBeLessThanOrEqual(1.000001);
    if (i > 60 && i < 230) expect(sum).toBe(0);
    if (i > 240) th = Math.max(th, lips.TH);
    if (i < 60) lateral = Math.max(lateral, lips.L);
  }
  expect(th).toBeGreaterThan(0.1);
  expect(lateral).toBeGreaterThan(0.1);
  expect(track!(0.28)).toEqual(track!(0.28));
  expect(track!(3)).toBeUndefined();
});
