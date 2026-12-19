// Fit a diffuse environment to each clean plate. The reference only sees
// one side of the set. Stretch it over the rear hemisphere for low-frequency
// colour, then use a softened reflection around the camera as fill.
import { SphericalHarmonics3, Vector3 } from "three";
import { createRequire } from "node:module";
import { resolve, join } from "node:path";
import { writeFile } from "node:fs/promises";
import {
  environments,
  physicalSet,
} from "../../apps/web/src/components/patient-avatar/locations.ts";
import assert from "node:assert/strict";

const [tools, assets, output] = process.argv.slice(2);
assert(
  tools && assets && output,
  "Expected authoring packages, web scene directory and destination JSON",
);
const sharp = createRequire(resolve(tools, "package.json"))("sharp");
const result = {};
const pi = Math.PI;
const sampleCount = 24576;
const linear = Float64Array.from({ length: 256 }, (_, i) => {
  const v = i / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});
const luma = new Vector3(0.2126, 0.7152, 0.0722);
const forward = new Vector3(0, 0, 1);

for (const id of new Set(environments.map(physicalSet))) {
  const {
    data,
    info: { width, height, channels },
  } = await sharp(join(assets, id + ".webp"))
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  assert(channels === 3);
  const sh = new SphericalHarmonics3();
  const basis = Array(9).fill(0);
  const direction = new Vector3(),
    rgb = new Vector3();
  const average = new Vector3();
  // Integrate equal solid angles on a Fibonacci sphere, in linear light.
  for (let j = 0; j < sampleCount; j++) {
    const t = (j + 0.5) / sampleCount;
    const y = 2 * t - 1,
      radial = Math.sqrt(1 - y * y);
    const phi = j * pi * (3 - Math.sqrt(5));
    direction.set(Math.cos(phi) * radial, y, Math.sin(phi) * radial);
    const u = 0.5 + Math.atan2(direction.x, Math.abs(direction.z)) / pi;
    const v = 0.5 - Math.asin(direction.y) / pi;
    const pixel =
      3 *
      (Math.min(width - 1, Math.floor(u * width)) +
        width * Math.min(height - 1, Math.floor(v * height)));
    rgb.set(
      linear[data[pixel]],
      linear[data[pixel + 1]],
      linear[data[pixel + 2]],
    );
    SphericalHarmonics3.getBasisAt(direction, basis);
    average.addScaledVector(rgb, 1 / sampleCount);
    for (let n = 0; n < 9; n++)
      sh.coefficients[n].addScaledVector(
        rgb,
        (basis[n] * 4 * pi) / sampleCount,
      );
  }
  // Normalise exposure and partially adapt to the white point. A full
  // adaptation would remove the green bounce under the oak, while using
  // the raw plate on skin would double the existing photographic grade.
  const white = average.dot(luma);
  const adaptation = average
    .clone()
    .lerp(new Vector3(white, white, white), 0.42);
  for (let n = 0; n < 9; n++) {
    sh.coefficients[n].divide(adaptation);
    // The front hemisphere and higher bands are uncertain. Soften them.
    if (n > 0) sh.coefficients[n].multiplyScalar(n < 4 ? 0.79 : 0.63);
  }
  const front = sh.getIrradianceAt(forward, new Vector3());
  const exposure = pi / front.dot(luma);
  sh.scale(exposure);
  result[id] = sh.toArray().map((v) => Number(v.toFixed(6)));
  assert(result[id].every(Number.isFinite));
  console.log(
    id,
    "front",
    front
      .multiplyScalar(exposure / pi)
      .toArray()
      .map((x) => x.toFixed(2)),
  );
}
await writeFile(output, JSON.stringify(result, null, 2) + "\n");
