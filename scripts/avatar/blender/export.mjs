import { build } from "vite";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const [output, raw, examples] = process.argv.slice(2);
assert(
  output,
  "Expected JSON output path followed optionally by mono 16 kHz f32le audio and a directory of bilingual WAV files",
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
const { authoringData, worldMap, personalTake } = await import(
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
if (examples) {
  assert(raw, "The bilingual package also needs a common comparison recording");
  const dir = join(dirname(output), "performances");
  await mkdir(dir, { recursive: true });
  source.performances = [];
  for (const { id } of source.cast)
    for (const lang of ["en", "fr"]) {
      const file = id + "-" + lang + ".wav";
      const audio = await readFile(join(examples, file));
      assert(
        audio.length <= 6 * 1024 * 1024 &&
          audio.toString("ascii", 0, 4) === "RIFF" &&
          audio.toString("ascii", 8, 12) === "WAVE",
        file + " must be a local WAV up to 6 MiB",
      );
      const pcm = execFileSync(
        "ffmpeg",
        [
          "-v",
          "error",
          "-f",
          "wav",
          "-i",
          "pipe:0",
          "-ac",
          "1",
          "-ar",
          "16000",
          "-f",
          "f32le",
          "pipe:1",
        ],
        { input: audio, maxBuffer: 16000 * 4 * 121 },
      );
      assert(
        pcm.length > 0 && pcm.length % 4 === 0 && pcm.length <= 16000 * 4 * 120,
        file,
      );
      const take = await personalTake(
        new Float32Array(Uint8Array.from(pcm).buffer),
        id,
        lang,
      );
      assert(take.poses.length > take.cut && take.text);
      const sha256 = createHash("sha256").update(audio).digest("hex");
      source.performances.push({ ...take, file, sha256 });
      await writeFile(join(dir, file), audio);
      console.log(file, take.room, take.shot, take.poses.length, "frames");
    }
}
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
