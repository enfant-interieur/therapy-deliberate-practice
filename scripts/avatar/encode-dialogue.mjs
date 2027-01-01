// Render both sets of verified WAV recordings. One constant gain per line
// preserves the dynamics of the take, with headroom for MP3 encoding.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { examples, followUps } from "./demo-cast.mjs";

const [source, destination, mode] = process.argv.slice(2);
assert(
  source && destination && (!mode || mode === "--measure"),
  "Supply the dialogue source folder and an MP3 output folder, optionally --measure",
);
mkdirSync(destination, { recursive: true });

function gain(file) {
  const { status, stderr } = spawnSync(
    "ffmpeg",
    [
      "-nostdin",
      "-nostats",
      "-hide_banner",
      "-i",
      file,
      "-af",
      "ebur128=peak=true",
      "-f",
      "null",
      "-",
    ],
    { encoding: "utf8" },
  );
  assert.equal(status, 0, "Cannot measure " + file);
  const report = stderr.split("Integrated loudness:").at(-1);
  const loudness = Number(report.match(/I:\s*(-?[\d.]+) LUFS/)?.[1]);
  const peak = Number(report.match(/Peak:\s*(-?[\d.]+) dBFS/)?.[1]);
  assert(
    Number.isFinite(loudness) && Number.isFinite(peak),
    "Missing audio levels for " + file,
  );
  return Math.min(-18 - loudness, -1.6 - peak).toFixed(1);
}

for (const person of Object.keys(examples))
  for (const lang of ["en", "fr"]) {
    assert(followUps[person]?.[lang] && examples[person]?.[lang]);
    const stem = person + "-" + lang;
    for (const part of ["opening", "follow-up"]) {
      const wav = join(source, part, stem + ".wav");
      const target = join(
        destination,
        stem + (part === "opening" ? ".mp3" : "-2.mp3"),
      );
      execFileSync("ffmpeg", [
        "-v",
        "error",
        "-nostdin",
        "-y",
        "-i",
        wav,
        "-af",
        "volume=" +
          gain(wav) +
          "dB,afade=t=in:d=0.008,areverse,afade=t=in:d=0.008,areverse",
        "-map_metadata",
        "-1",
        "-codec:a",
        "libmp3lame",
        "-ar",
        "24000",
        "-ac",
        "1",
        "-b:a",
        "80k",
        target,
      ]);
    }
  }
for (const args of [[], ["--follow-up"]]) {
  execFileSync(
    process.execPath,
    [
      "--import",
      "tsx",
      "scripts/avatar/pack-rehearsal.mjs",
      destination,
      ...args,
      ...(mode ? [mode] : []),
    ],
    { stdio: "inherit" },
  );
}
