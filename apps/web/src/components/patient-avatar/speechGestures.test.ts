import { expect, it } from "vitest";
import { sampleTrack, shapes } from "./articulation";
import { expression } from "./expression";
import { speechGestures } from "./speechGestures";

it("places breaths in voiced gaps without following brief closures or trailing silence", () => {
  const levels = new Float32Array(600).fill(0.6);
  levels.fill(0, 0, 30);
  levels.fill(0, 105, 125);
  levels.fill(0, 190, 234);
  levels.fill(0, 257, 288);
  levels.fill(0, 410, 456);
  levels.fill(0, 530);
  const at = speechGestures(levels, 6);
  expect(at(0).rests).toEqual([2.12, 4.33]);
  const peak = at(2.295);
  expect(peak.breath).toBeGreaterThan(0.55);
  expect(at(1.14).breath).toBe(0);
  expect(at(3.55).breath).toBe(0);
  expect(at(5.85).breath).toBe(0);
  expect(at(2.295)).toEqual(peak);
  expect(at(6.1).remaining).toBe(0);
});

it("retimes one blink to the pause while keeping a final consonant intact", () => {
  const levels = new Float32Array(440).fill(0.68);
  levels.fill(0, 192, 232);
  const poses = new Float32Array(levels.length * shapes.length);
  for (let i = 428; i < 440; i++)
    poses[i * shapes.length + shapes.indexOf("PP")] = 0.87;
  const sample = sampleTrack({ levels, poses });
  const at = (time: number) => expression(time, sample(time), true);
  expect(at(1.87).weights.eyeBlinkLeft).toBe(0);
  expect(at(2.12).weights.eyeBlinkLeft).toBe(1);
  expect(at(2.38).weights.eyeBlinkLeft).toBe(0);
  expect(at(4.36).weights.viseme_PP).toBeGreaterThan(0.45);
  expect(at(4.36).posture.breathIn).toBeCloseTo(0);
});
