// Export the six appearances and the stills used in reduced-motion mode
// from the same WebGL camera captures. No models are loaded for that mode.
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { characters } from "../../apps/web/src/components/patient-avatar/cast.ts";
import {
  environments,
  sceneFile,
} from "../../apps/web/src/components/patient-avatar/locations.ts";
const [tools, rendered, output] = process.argv.slice(2);
assert(
  tools && rendered && output,
  "Expected tools, render and avatar directories",
);
const sharp = createRequire(resolve(tools, "package.json"))("sharp");
const photos = join(output, "characters");
const scenes = join(output, "scenes");
await mkdir(photos, { recursive: true });
await mkdir(scenes, { recursive: true });
let total = 0;
for (const person of characters) {
  const close = sharp(join(rendered, person + "-office-close.png"));
  const { width, height } = await close.metadata();
  assert(width === 1440 && height === 810, "Expected the wide review viewport");
  const photo = await close
    .extract({ left: 518, top: 56, width: 560, height: 560 })
    .resize(128)
    .webp({ quality: 88, effort: 5 })
    .toFile(join(photos, person + ".webp"));
  assert(photo.size <= 12 * 1024);
  total += photo.size;
  for (const room of environments) {
    const shot = sharp(join(rendered, person + "-" + room + ".png"));
    const result = await shot
      .resize(1280)
      .webp({ quality: 85, effort: 5 })
      .toFile(join(scenes, sceneFile(room, "still", person)));
    assert(
      result.size < 384 * 1024 && result.height === 720,
      person + " " + room,
    );
  }
}
console.log(
  characters.length +
    " patient portraits (" +
    total +
    " bytes), " +
    characters.length * environments.length +
    " matching stills",
);
