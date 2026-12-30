import { expect, it } from "vitest";
import { phraseTiming } from "./phraseTiming";

const text = "I saw Dr. Terry. I went home.";
const levels = () =>
  new Float32Array(480).fill(0.6, 35, 205).fill(0.44, 265, 440);
it("uses the middle of a measured pause and leaves surrounding silence in place", () => {
  expect(phraseTiming(text, "en-US", 4.8, levels())).toEqual([
    { text: "I saw Dr. Terry.", start: 0, end: 2.35 },
    { text: "I went home.", start: 2.35, end: 4.8 },
  ]);
});

it("keeps French punctuation, abbreviations and the actual player duration", () => {
  expect(
    phraseTiming(
      "J’ai vu M. Martin. Tu l’as vu aussi ?",
      "fr-CA",
      4.83,
      [2.35, 4.8],
    ),
  ).toEqual([
    { text: "J’ai vu M. Martin.", start: 0, end: 2.35 },
    { text: "Tu l’as vu aussi ?", start: 2.35, end: 4.83 },
  ]);
});

it("cannot select a mismatched or implausible set of time marks", () => {
  for (const timing of [
    null,
    [],
    [1, 2, 4.8],
    [4.7, 4.8],
    [2, 5.1],
    [2, NaN],
    [-0.5, 4.8],
    [Infinity, 4.8],
    new Float32Array(480),
    levels().fill(1),
    levels().fill(NaN),
    new Float32Array(4900),
  ]) {
    expect(phraseTiming(text, "en", 4.8, timing)).toEqual([]);
  }
  for (const length of [0, -1, NaN, Infinity, 121]) {
    expect(phraseTiming(text, "en", length, levels())).toEqual([]);
  }
});

it("withholds replay when no safe interior pause is near the sentence break", () => {
  const wrong = new Float32Array(480).fill(0.7, 0, 50).fill(0.6, 120);
  expect(phraseTiming(text, "en", 4.8, wrong)).toEqual([]);
  expect(phraseTiming("One line only.", "en", 4.8, levels())).toEqual([]);
  expect(phraseTiming(text.repeat(300), "en", 4.8, levels())).toEqual([]);
  expect(phraseTiming(text, "", 4.8, levels())).toEqual([]);
});
