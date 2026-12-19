import { expect, it } from "vitest";
import { cosines, curvatures, integrateDiffusion } from "./diffusion";

it("leaves flat diffuse response alone and broadens the red terminator most", () => {
  const lut = integrateDiffusion();
  expect(lut.length).toBe(cosines * curvatures * 4);
  for (let x = 0; x < cosines; x++)
    expect([...lut.subarray(x * 4, x * 4 + 4)]).toEqual([128, 128, 128, 255]);
  const i = ((curvatures - 1) * cosines + cosines / 2 - 1) * 4;
  expect(lut[i]).toBeGreaterThan(lut[i + 1]);
  expect(lut[i + 1]).toBeGreaterThan(lut[i + 2]);
  expect(lut[i + 2]).toBeGreaterThan(128);
  expect(lut.at(-4)).toBeLessThan(128);
});
