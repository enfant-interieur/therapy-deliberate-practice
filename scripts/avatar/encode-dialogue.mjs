// Export the synthetic studio takes. All adjustments are for these specific WAVs.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { examples, followUps } from "./demo-cast.mjs";

const [source, destination] = process.argv.slice(2);
assert(
  source && destination,
  "Supply the dialogue source folder and an MP3 output folder",
);
mkdirSync(destination, { recursive: true });
const gain = {
  violet: [1.1, 0.7],
  malik: [1.7, 1.7],
  elise: [-1.5, -0.7],
  kenji: [0.1, -0.6],
  nadia: [-1.4, -0.1],
  rafael: [-0.1, 0],
};

// Extend two existing quiet intervals, with 6 ms ramps at the splice.
const gaps = { "kenji-en": [4.023, 0.32], "nadia-fr": [4.41, 0.36] };
function mix(stem, db) {
  const level = "volume=" + db.toFixed(1) + "dB";
  if (!gaps[stem]) return ["-af", level];
  const [time, duration] = gaps[stem];
  return [
    "-filter_complex",
    "[0:a]atrim=end=" +
      time +
      ",asetpts=PTS-STARTPTS,afade=t=out:st=" +
      (time - 0.006).toFixed(3) +
      ":d=0.006,apad=pad_dur=" +
      duration +
      "[a];" +
      "[0:a]atrim=start=" +
      time +
      ",asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.006[b];" +
      "[a][b]concat=n=2:v=0:a=1," +
      level,
  ];
}
for (const person of Object.keys(examples)) {
  for (const [index, lang] of ["en", "fr"].entries()) {
    assert(followUps[person]?.[lang] && examples[person]?.[lang]);
    const stem = person + "-" + lang;
    for (const part of ["opening", "follow-up"]) {
      const next = part === "follow-up";
      const file = join(destination, stem + (next ? "-2.mp3" : ".mp3"));
      execFileSync("ffmpeg", [
        "-v",
        "error",
        "-nostdin",
        "-y",
        "-i",
        join(source, part, stem + ".wav"),
        ...(next ? mix(stem, gain[person][index]) : []),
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
        file,
      ]);
    }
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
    ],
    { stdio: "inherit" },
  );
}
