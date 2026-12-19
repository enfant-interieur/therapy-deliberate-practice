import { expect, it } from "vitest";
import { measureFrames, articulation } from "./articulation";
import { characters } from "./cast";
import { expression, gazeTime } from "./expression";
import { speechHints } from "./speechHints";
import { adaptiveResolution } from "./patientFrames";

const signal = () => {
  const samples = new Float32Array(16000 * 3);
  const tones = [[200], [350, 900], [800, 1250], [300, 2400]];
  tones.forEach((frequencies, j) => {
    for (let i = 0; i < 6400; i++) {
      samples[4000 + 9280 * j + i] =
        (frequencies.reduce(
          (sum, f) => sum + Math.sin((2 * Math.PI * f * i) / 16000),
          0,
        ) *
          0.2) /
        Math.sqrt(frequencies.length);
    }
  });
  return {
    length: samples.length,
    numberOfChannels: 2,
    getChannelData: (i: number) =>
      i ? samples : new Float32Array(samples.length),
  };
};

it("differentiates equally loud sounds on the media clock and releases each shape in silence", async () => {
  const buffer = signal();
  const at = (await articulation(buffer, measureFrames(buffer), () => true))!;
  const face = (time: number) => expression(time, at(time)).weights;
  const shapes = ["viseme_PP", "viseme_O", "viseme_aa", "viseme_I"];
  const mouth = (time: number) =>
    Object.entries(face(time))
      .filter(([name]) => name.startsWith("viseme_"))
      .sort((a, b) => b[1] - a[1]);
  shapes.forEach((shape, i) => {
    const start = 0.25 + 0.58 * i;
    for (let j = 12; j <= 28; j++) {
      const time = start + j * 0.01;
      expect(mouth(time)[0][0]).toBe(shape);
      if (!i) expect(face(time).jawOpen).toBeLessThan(0.001);
    }
    expect(mouth(start - 0.09)[0][1]).toBe(0);
    expect(mouth(start + 0.09)[0][1]).toBeGreaterThan(0.18);
    expect(mouth(start + 0.49)[0][1]).toBe(0);
  });
  expect(face(1.87).eyeBlinkLeft).toBeGreaterThan(0.97);
  expect(face(2.11).eyeLookInLeft).toBeGreaterThan(0.1);
  expect(face(0.38).browInnerUp).toBeGreaterThan(face(0).browInnerUp);
  expect(face(2.22)).toEqual(face(2.22));
  expect(
    await articulation(buffer, measureFrames(buffer), () => false),
  ).toBeUndefined();
});

it("reduces pixel cost only after sustained delays and restores detail one step at a time", () => {
  const quality = adaptiveResolution();
  let t = 0;
  quality.observe(t);
  const add = (ms: number, n: number) => {
    for (let i = 0; i < n; i++) quality.observe((t += ms));
  };
  add(33.4, 120);
  add(60, 7);
  add(33.4, 5);
  expect(quality.scale).toBe(1);
  add(60, 8);
  add(33.4, 3);
  expect(quality.scale).toBe(1);
  add(33.4, 1);
  expect(quality.scale).toBe(0.8);
  add(60, 7);
  add(900, 1);
  add(60, 5);
  expect(quality.scale).toBe(0.8);
  quality.reset();
  add(55, 13);
  expect(quality.scale).toBe(0.64);
  add(33.4, 90);
  expect(quality.scale).toBe(0.64);
  add(33.4, 50);
  expect(quality.scale).toBe(0.8);
  add(33.4, 140);
  expect(quality.scale).toBe(1);
});

it("recovers from repeated long frames without penalizing an isolated stall or a new clip", () => {
  const quality = adaptiveResolution();
  const sample = (times: number[]) => times.forEach((t) => quality.observe(t));
  sample([0, 33, 950, 985, 1018, 1400, 1850]);
  expect(quality.scale).toBe(1);
  quality.reset();
  sample([2900, 3300, 3700]);
  expect(quality.scale).toBe(1);
  quality.observe(4100);
  expect(quality.scale).toBe(0.5);
  sample([4510, 4920, 5330]);
  expect(quality.scale).toBe(0.4);
  for (let i = 1; i <= 140; i++) quality.observe(5330 + i * 33.4);
  expect(quality.scale).toBe(0.5);
});

it.each(["en", "fr"])(
  "keeps a low voiced nasal distinct from a lip seal in %s",
  async (language) => {
    const tone = Float32Array.from(
      { length: 1760 },
      (_, i) => 0.24 * Math.sin((i * Math.PI) / 40),
    );
    const pcm = {
      getChannelData: () => tone,
      length: tone.length,
      numberOfChannels: 1,
    };
    const sample = async (text: string) => {
      const track = await articulation(pcm, measureFrames(pcm), () => true, {
        text,
        language,
      });
      return track!(0.048)!.lips;
    };
    const m = await sample("m"),
      n = await sample("n");
    expect(m.PP).toBeGreaterThan(0.65);
    expect(n.PP).toBeLessThan(0.05);
    expect(n.DD).toBeGreaterThan(0.6);
    if (language === "en")
      expect(speechHints({ text: "asking", language }).at(-1)).toBe("DD");
    else
      expect(speechHints({ text: "j’ai mal", language })).toEqual([
        "CH",
        "E",
        "PP",
        "aa",
        "L",
      ]);
  },
);

it("breathes from the upper spine and holds independent hand and posture controls on the media clock", async () => {
  const clip = signal();
  const sample = (await articulation(clip, measureFrames(clip), () => true))!;
  const posture = (time: number) =>
    expression(time, sample(time), true).posture;
  expect(Object.values(posture(0))).toEqual([0, 0, 0]);
  expect(posture(1.68).leanForward).toBeGreaterThan(0.24);
  expect(posture(1.68).handPress).toBeGreaterThan(0.2);
  expect(posture(1.68).breathIn).toBeGreaterThan(0.3);
  for (let tick = 0; tick < 300; tick++) {
    expect(
      Object.values(posture(tick / 100)).every((v) => v >= 0 && v <= 1),
    ).toBe(true);
  }
  expect(posture(0.5)).toEqual(posture(0.5));
});

it("keeps the brows in range during quiet turns at both ends of a head sway", () => {
  for (const person of characters) {
    let low = 1,
      high = 0;
    for (let frame = 0; frame < 24 * 30; frame++) {
      const { browOuterUpLeft: left, browOuterUpRight: right } = expression(
        frame / 30,
        undefined,
        true,
        person,
      ).weights;
      low = Math.min(low, left, right);
      high = Math.max(high, left, right);
    }
    expect(low).toBeGreaterThanOrEqual(0);
    expect(high).toBeGreaterThan(0.045);
    expect(high).toBeLessThanOrEqual(0.072);
  }
});

it("varies attention and breathing by character without moving a single speech cue", async () => {
  const buffer = signal();
  const at = (await articulation(buffer, measureFrames(buffer), () => true))!;
  const motion = at(1.58);
  expect(motion?.lips.aa).toBeGreaterThan(0.1);
  const mouth = (p: ReturnType<typeof expression>) =>
    Object.entries(p.weights).filter(
      ([name]) => name === "jawOpen" || name.startsWith("viseme_"),
    );
  const neutral = expression(1.58, motion, true);
  const blinks = new Set<number>(),
    breaths = new Set<number>();
  for (const person of characters) {
    const peak = gazeTime(1.87, person);
    blinks.add(peak);
    expect(expression(peak, undefined, true, person).weights.eyeBlinkLeft).toBe(
      1,
    );
    expect(
      expression(peak + 0.23, undefined, true, person).weights.eyeBlinkRight,
    ).toBe(0);
    const pose = expression(1.58, motion, true, person);
    breaths.add(pose.posture.breathIn);
    expect(pose).toEqual(expression(1.58, motion, true, person));
    expect(mouth(pose)).toEqual(mouth(neutral));
    expect(pose.lowerJaw).toBe(neutral.lowerJaw);
    for (let frame = 0; frame < 24 * 30; frame++) {
      const { weights, posture } = expression(frame / 30, motion, true, person);
      const values = Object.values(weights).concat(Object.values(posture));
      if (values.some((v) => !Number.isFinite(v) || v < 0 || v > 1))
        throw Error(person + " out of range at " + frame);
    }
  }
  expect(blinks.size).toBe(characters.length);
  expect(breaths.size).toBe(characters.length);
});
