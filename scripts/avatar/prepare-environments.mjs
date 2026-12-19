// Prepare separate local light maps. The background contains no chair.
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { mkdir, stat } from "node:fs/promises";
import { resolve, join } from "node:path";
import assert from "node:assert/strict";
import optics from "../../apps/web/src/components/patient-avatar/optics.json" with { type: "json" };
const [tools, sources, output, rendered] = process.argv.slice(2);
assert(
  tools && sources && output,
  "Expected tools, source PNGs, public directory and optionally rendered stills.",
);
const sharp = createRequire(resolve(tools, "package.json"))("sharp");
await mkdir(output, { recursive: true });
async function write(image, id, quality, limit) {
  const path = join(output, id + ".webp");
  await image.webp({ quality, effort: 5 }).toFile(path);
  const { size } = await stat(path);
  assert(size <= limit * 1024, id + " exceeds " + limit + " KiB");
  console.log(id, size);
}
for (const [id, rect] of Object.entries(optics.seating)) {
  const shot = sharp(join(sources, id + ".png"));
  const clean = sharp(join(sources, id + "-clean.png"));
  for (const file of [shot, clean]) {
    const { width, height } = await file.metadata();
    assert(
      width === optics.width && height === optics.height,
      "Unexpected calibration on " + id,
    );
  }
  await write(clean, id, 83, 512);
  await write(shot.clone().extract(rect), id + "-seat", 88, 288);
  await write(shot.resize(224), id + "-small", 74, 16);
  if (rendered)
    await write(
      sharp(join(rendered, id + ".png")).resize(1280),
      id + "-still",
      85,
      384,
    );
}

// The two-person view reuses the cedar landscape and seat. The listener
// has a separate local atlas, and the thumbnail is a real camera render.
for (const [name, file] of [
  ["ritual-guide", "forest-listener"],
  ["therapist", "therapist"],
]) {
  const ref = fileURLToPath(
    new URL("./reference/" + file + ".png", import.meta.url),
  );
  await write(sharp(ref).resize(768), name, 85, 288);
}
if (rendered) {
  const ritual = sharp(join(rendered, "ritual.png"));
  await write(ritual.clone().resize(224), "ritual-small", 74, 16);
  await write(ritual.resize(1280), "ritual-still", 85, 384);
}
