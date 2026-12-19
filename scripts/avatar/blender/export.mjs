import { build } from "vite";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const [output, raw] = process.argv.slice(2);
assert(
  output,
  "Expected JSON output path followed optionally by mono 16 kHz f32le audio",
);
const [bundle] = await build({
  configFile: false,
  logLevel: "error",
  build: {
    write: false,
    lib: {
      entry: fileURLToPath(new URL("./stages.mjs", import.meta.url)),
      formats: ["es"],
    },
  },
});
const code = bundle.output.find(
  (file) => file.type === "chunk" && file.isEntry,
).code;
const { authoringData, worldMap } = await import(
  "data:text/javascript;base64," + Buffer.from(code).toString("base64")
);
const data = raw ? await readFile(raw) : undefined;
if (data)
  assert(
    data.length > 0 && data.length % 4 === 0 && data.length <= 16000 * 4 * 120,
  );
const source = await authoringData(
  data
    ? new Float32Array(data.buffer, data.byteOffset, data.length / 4)
    : undefined,
);
for (const { id } of source.sets)
  await writeFile(join(dirname(output), id + "-light.hdr"), worldMap(id));
await writeFile(output, JSON.stringify(source));
console.log(
  source.cast.length,
  "people",
  source.cast[0].poses.length,
  "frames",
  source.sets.map((s) => [s.id, s.meshes.map((obj) => obj.faces.length / 3)]),
);
