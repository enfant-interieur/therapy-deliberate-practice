import { expect, it } from "vitest";
import { cameraFollow } from "./camera";

it("matches camera positions at the same time on fast and slow screens", () => {
  const follow = cameraFollow();
  const delayed = cameraFollow();
  for (const lens of [follow, delayed]) {
    lens.aim(0.48, -0.46);
    lens.advance(0);
  }
  for (let i = 1; i < 9; i++) follow.advance((1000 / 30) * i);
  const next = delayed.advance(300);
  const current = follow.advance(300);
  expect(current.pan).toBeCloseTo(next.pan, 8);
  expect(current.tilt).toBeCloseTo(next.tilt, 8);
  expect(delayed.moving()).toBe(true);
});

it("stays within the image, stops after a stall and eases back from rest", () => {
  const lens = cameraFollow();
  expect(lens.moving()).toBe(false);
  lens.aim(4, -4);
  expect(lens.advance(50).pan).toBeCloseTo(0.038 * 0.24);
  expect(lens.advance(800)).toEqual({ pan: 0.038, tilt: -0.015 });
  expect(lens.moving()).toBe(false);
  lens.aim(0, 0);
  expect(lens.advance(5000).pan).toBeCloseTo(0.038 * 0.76);
  expect(lens.advance(5750)).toEqual({ pan: 0, tilt: 0 });
  expect(lens.moving()).toBe(false);
});
