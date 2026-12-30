import { expect, it } from "vitest";
import { cameraCuts, shotAt } from "./cinema";

const speaking = (length = 1050) => new Float32Array(length).fill(0.75);

it("starts wide and cuts in pauses, with identical shots on backward seeks", () => {
  const levels = speaking()
    .fill(0, 0, 32)
    .fill(0, 210, 250)
    .fill(0, 535, 550)
    .fill(0, 690, 750)
    .fill(0, 996);
  const cuts = cameraCuts(levels);
  expect(cuts).toEqual([
    { start: 0, view: "wide" },
    { start: 2.3, view: "medium" },
    { start: 7.2, view: "close" },
  ]);
  for (const [time, shot] of [
    [0, "wide"],
    [2.29, "wide"],
    [2.3, "medium"],
    [7.2, "close"],
    [10.5, "close"],
    [3, "medium"],
    [0, "wide"],
  ] as const)
    expect(shotAt(cuts, time)?.view).toBe(shot);
  expect(shotAt([], 100)).toBeUndefined();
});

it("keeps the manual shot without a distinct usable pause", () => {
  for (const audio of [
    speaking(),
    speaking(220).fill(0, 70, 150),
    speaking().fill(0, 275, 290),
    speaking().fill(0, 0, 202).fill(0, 830),
    speaking().fill(0),
    speaking().fill(NaN),
  ]) {
    expect(cameraCuts(audio)).toEqual([]);
  }
});

it("limits edits, respects recording marks and holds each composition", () => {
  const levels = speaking();
  for (let i = 60; i < 1050; i += 75) levels.fill(0, i, i + 28);
  const edit = cameraCuts(levels);
  expect(edit.length).toBe(3);
  expect(cameraCuts(levels, [1, 10.5])).toEqual([]);
  expect(cameraCuts(levels, [4.49, 10.5])).toEqual([
    { start: 0, view: "wide" },
    { start: 4.49, view: "close" },
  ]);
  const transitions = edit.map((cut) => cut.start).concat(levels.length / 100);
  for (let i = 1; i < transitions.length; i++)
    expect(transitions[i] - transitions[i - 1]).toBeGreaterThanOrEqual(1.85);
});
