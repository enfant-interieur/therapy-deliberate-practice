// Reproducible 24 fps review exports from the web camera. The film has no
// effect on playback or the assigned recordings in the practice application.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { pipeline } from "node:stream/promises";
import {
  characters,
  characterName,
} from "../../apps/web/src/components/patient-avatar/cast.ts";
import { excerpts } from "./demo-cast.mjs";
const [clips, folder, dest, option] = process.argv.slice(2);
assert(
  clips && folder && dest,
  "Expected excerpt WAV folder, working folder and film destination",
);
const root = resolve(folder);
const render = fileURLToPath(new URL("./render-scenes.mjs", import.meta.url));
const fps = 24;
const samplerate = 24000;
const adjustment = {
  violet: 1,
  malik: 2.1,
  elise: -2.2,
  kenji: -0.7,
  nadia: -0.6,
  rafael: 0.2,
};
const translation = {
  violet: "Je dis toujours que ça va, même quand ça ne va pas.",
  malik:
    "Ma fille m’a demandé pourquoi je ne me reposais jamais.\nJe n’ai pas su quoi lui répondre.",
  elise: "Certains matins, je prépare encore du thé pour deux.",
  kenji: "J’avais écrit le message. Je n’arrivais pas à l’envoyer.",
  nadia:
    "Hier, j’ai rangé mon téléphone et je suis restée ici pendant une heure.",
  rafael: "J’aimerais parler de mon frère aujourd’hui.",
};
const dialogue = [
  [0.23, 2.22, "Maybe I'm asking too much.", "J’en demande peut-être trop."],
  [
    2.26,
    5.46,
    "I feel like I'm constantly trying to make everyone happy.",
    "J’ai l’impression de passer mon temps à essayer de faire plaisir à tout le monde.",
  ],
  [
    5.5,
    7.43,
    "But I never seem to get it right.",
    "Mais je n’y arrive jamais.",
  ],
  [
    7.48,
    10.56,
    "Sometimes, I just want to be quiet for a while.",
    "Parfois, j’ai juste envie d’un peu de calme.",
  ],
];
const ffmpeg = (...args) =>
  execFileSync(
    "ffmpeg",
    ["-hide_banner", "-loglevel", "error", "-y", ...args],
    { maxBuffer: 16777216 },
  );
async function section(id) {
  const location = join(root, id);
  await mkdir(location, { recursive: true });
  const audio = join(location, "narration.wav");
  const single = id === "take";
  if (option !== "--reuse") {
    if (single) await copyFile(join(clips, "line.wav"), audio);
    else
      ffmpeg(
        "-i",
        join(clips, id + ".wav"),
        "-af",
        "volume=" + adjustment[id] + "dB,adelay=400:all=1,apad=pad_dur=0.2",
        "-ar",
        "24000",
        "-ac",
        "1",
        "-c:a",
        "pcm_s16le",
        audio,
      );
    execFileSync(
      process.execPath,
      [render, location, "5187", ...(single ? ["--take"] : ["--cast", id])],
      { stdio: "inherit" },
    );
  }
  const pcm = ffmpeg(
    "-i",
    audio,
    "-ac",
    "1",
    "-ar",
    String(samplerate),
    "-f",
    "s16le",
    "-",
  );
  const samples = samplerate / fps;
  const count = Math.ceil(pcm.length / (2 * samples));
  const padded = Buffer.alloc(count * 2 * samples);
  pcm.copy(padded);
  return { id, location, count, padded };
}
function stamp(t) {
  const date = new Date(Math.round(1000 * t));
  return date.toISOString().slice(11, 23);
}
function wrap(s) {
  if (s.length <= 42 || s.includes("\n")) return s;
  let j = 0;
  for (let i = 0; i < s.length; i++)
    if (s[i] === " " && Math.abs(i - s.length / 2) < Math.abs(j - s.length / 2))
      j = i;
  return s.slice(0, j) + "\n" + s.slice(j + 1);
}
function captions(events, k) {
  return (
    "WEBVTT\n\n" +
    events
      .map((e) => stamp(e[0]) + " --> " + stamp(e[1]) + "\n" + wrap(e[k]))
      .join("\n\n") +
    "\n"
  );
}
async function encode(title, actors) {
  const sequences = [],
    events = [];
  let duration = 0;
  for (const id of actors) {
    const seq = await section(id);
    sequences.push(seq);
    const end = duration + seq.count / fps;
    if (id === "take") events.push(...dialogue);
    else {
      const text = excerpts[id].text;
      const name = characterName[id];
      // The name on the wide shot also identifies speakers in the captions.
      if (id === "malik") {
        const split = duration + 3.53;
        const [a, b] = text.split(". ");
        const [c, d] = translation[id].split("\n");
        events.push(
          [
            duration + 0.56,
            split - 0.04,
            name + " · " + a + ".",
            name + " · " + c,
          ],
          [split, end - 0.28, b, d],
        );
      } else
        events.push([
          duration + 0.55,
          end - 0.28,
          name + " · " + text,
          name + " · " + translation[id],
        ]);
    }
    duration = end;
  }
  const soundtrack = join(root, title + ".pcm");
  await writeFile(soundtrack, Buffer.concat(sequences.map((s) => s.padded)));
  const captionsDir = join(dest, "Captions");
  await mkdir(captionsDir, { recursive: true });
  const en = join(captionsDir, title + ".en.vtt"),
    fr = join(captionsDir, title + ".fr.vtt");
  await writeFile(en, captions(events, 2));
  await writeFile(fr, captions(events, 3));
  const target = join(dest, title + ".mp4");
  async function* frames() {
    for (const { location, count } of sequences) {
      for (let i = 0; i < count; i++)
        yield await readFile(
          join(location, "frame" + String(i).padStart(4, "0") + ".jpg"),
        );
    }
  }
  const encoder = spawn(
    "ffmpeg",
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-f",
      "image2pipe",
      "-framerate",
      "24",
      "-c:v",
      "mjpeg",
      "-i",
      "pipe:0",
      "-f",
      "s16le",
      "-ar",
      "24000",
      "-ac",
      "1",
      "-i",
      soundtrack,
      "-i",
      en,
      "-i",
      fr,
      "-map",
      "0:v",
      "-map",
      "1:a",
      "-map",
      "2:s",
      "-map",
      "3:s",
      "-vf",
      "scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p",
      "-colorspace",
      "bt709",
      "-color_primaries",
      "bt709",
      "-color_trc",
      "bt709",
      "-c:v",
      "libx264",
      "-crf",
      "15",
      "-preset",
      "medium",
      "-threads",
      "6",
      "-c:a",
      "aac",
      "-ar",
      "48000",
      "-b:a",
      "144k",
      "-c:s",
      "mov_text",
      "-metadata:s:s:0",
      "language=eng",
      "-metadata:s:s:1",
      "language=fra",
      "-metadata:s:a:0",
      "language=eng",
      "-metadata",
      "title=Therapy Studio · " + (actors.length === 1 ? "Dialogue" : "Cast"),
      "-metadata",
      "comment=Fictional characters and synthetic voices. Captured in WebGL.",
      "-disposition:s:0",
      "0",
      "-disposition:s:1",
      "0",
      "-movflags",
      "+faststart",
      target,
    ],
    { stdio: ["pipe", "inherit", "inherit"] },
  );
  const [[status]] = await Promise.all([
    once(encoder, "close"),
    pipeline(frames(), encoder.stdin),
  ]);
  assert.equal(status, 0);
  const { streams } = JSON.parse(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-show_streams",
      "-of",
      "json",
      target,
    ]),
  );
  const [video, audio] = streams;
  assert.equal(streams.length, 4);
  assert.equal(+video.nb_frames, Math.round(duration * fps));
  assert(Math.abs(+audio.duration - duration) < 0.022);
  console.log(
    title,
    video.nb_frames,
    "frames",
    video.duration,
    "seconds of video",
    audio.duration,
    "seconds of audio",
  );
}
await mkdir(dest, { recursive: true });
await encode("Therapy-Cast", characters);
await encode("Therapy-Dialogue", ["take"]);
