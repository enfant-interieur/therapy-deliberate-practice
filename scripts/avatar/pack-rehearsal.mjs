// Run with node --import tsx from the repository root after encoding the clips.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { examples, followUps } from "./demo-cast.mjs";
import {
  buildTrack,
  measureFrames,
  rate,
} from "../../apps/web/src/components/patient-avatar/articulation.ts";
import {
  motionOwner,
  readRecordedMotion,
} from "../../apps/web/src/components/patient-avatar/recordedMotion.ts";
import {
  recordedPhrases,
  followUpPhrases,
} from "../../apps/web/src/pages/rehearsal/recordedPhrases.ts";
import { phraseTiming } from "../../apps/web/src/components/patient-avatar/phraseTiming.ts";

const args = process.argv.slice(2);
const second = args.includes("--follow-up");
const measure = args.includes("--measure");
const timings = {};
const root =
  args.find((arg) => !arg.startsWith("--")) ?? "apps/web/public/rehearsal";
// ID3v2.4 stores the length of each frame and the total body in four
// seven-bit digits. Seven-bit quantization also avoids false MPEG syncs.
const size = (n) =>
  Buffer.from([n >> 21, (n >> 14) & 127, (n >> 7) & 127, n & 127]);
const quantize = (values) =>
  Buffer.from(Uint8Array.from(values, (v) => Math.round(v * 127)));

function audioBytes(file) {
  assert.equal(file.toString("latin1", 0, 6), "ID3\x04\0\0");
  const end = 10 + file.subarray(6, 10).reduce((n, b) => 128 * n + b, 0);
  assert.equal(file[end], 0xff);
  assert.equal(file[end + 1] & 0xe0, 0xe0);
  return file.subarray(end);
}

function pack(track, audio) {
  const data = Buffer.concat([
    Buffer.from(motionOwner),
    quantize(track.levels),
    quantize(track.poses),
  ]);
  const frame = Buffer.concat([
    Buffer.from("PRIV"),
    size(data.length),
    Buffer.alloc(2),
    data,
  ]);
  const result = Buffer.concat([
    Buffer.from("ID3\x04\0\0"),
    size(frame.length),
    frame,
    audio,
  ]);
  assert.ok(result.length <= 160 * 1024);
  assert.deepEqual(audioBytes(result), audio);
  return result;
}

const output = [];
for (const language of ["en", "fr"]) {
  const strings = JSON.parse(
    readFileSync("apps/web/src/locales/" + language + "/common.json", "utf8"),
  );
  for (const [name, lines] of Object.entries(second ? followUps : examples)) {
    const text = lines[language];
    assert.equal(
      strings.rehearsal3d[second ? "followUps" : "stories"][name].line,
      text,
    );
    const file = join(
      root,
      name + "-" + language + (second ? "-2.mp3" : ".mp3"),
    );
    const samples = execFileSync(
      "ffmpeg",
      [
        "-v",
        "error",
        "-i",
        file,
        "-ac",
        "1",
        "-ar",
        String(rate),
        "-f",
        "f32le",
        "pipe:1",
      ],
      { maxBuffer: 2 * 1024 * 1024 },
    );
    const pcm = new Float32Array(
      samples.buffer,
      samples.byteOffset,
      samples.length / 4,
    );
    const duration = pcm.length / rate;
    const buffer = {
      length: pcm.length,
      numberOfChannels: 1,
      getChannelData: () => pcm,
    };
    const track = await buildTrack(buffer, measureFrames(buffer), () => true, {
      language,
      text,
    });
    const packed = pack(track, audioBytes(readFileSync(file)));
    const restored = readRecordedMotion(
      Uint8Array.from(packed).buffer,
      duration,
    );
    assert.ok(restored);
    for (const key of ["levels", "poses"]) {
      assert.equal(restored[key].length, track[key].length);
      assert.ok(
        restored[key].every((v, i) => Math.abs(track[key][i] - v) < 0.004),
      );
    }
    const phrases = phraseTiming(text, language, duration, restored.levels);
    const marks = (second ? followUpPhrases : recordedPhrases)[name][language];
    if (measure) {
      timings[name] ??= {};
      timings[name][language] = phrases.map(({ end }) =>
        Number(end.toFixed(3)),
      );
      continue;
    }
    assert.equal(phrases.length, marks.length, file);
    phrases.forEach(({ end }, i) =>
      assert.ok(Math.abs(end - marks[i]) < 0.025),
    );
    output.push({ file, packed });
  }
}
if (measure) console.log(JSON.stringify(timings));
for (const { file, packed } of output) {
  writeFileSync(file, packed);
  console.log(file, packed.byteLength);
}
