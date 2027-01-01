// Run with node --import tsx. This offline renderer accepts only the
// fictional bilingual demo cast. Nothing from a learner enters this job.
import { strict as assert } from "node:assert";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CLOUD_MODEL_ROLES } from "@deliberate/shared";
import { synthesizeLiveSpeech } from "../../apps/api/src/providers/liveSpeech.ts";
import { examples, followUps } from "./demo-cast.mjs";

const cast = {
  violet: {
    en: "gleam",
    fr: "brise",
    direction:
      "A younger adult, softly hesitant, worn out from trying too hard. A soft, slightly breathy voice.",
  },
  malik: {
    en: "meridian",
    fr: "sillage",
    direction:
      "A father with a deep, warm and slightly rough voice. Tired and regretful.",
  },
  elise: {
    en: "halo",
    fr: "brise",
    direction:
      "A woman in her sixties. Measured, intimate, grieving quietly. Slightly low pitch.",
  },
  kenji: {
    en: "ripple",
    fr: "sillage",
    direction:
      "A young man, thoughtful, with a soft, light voice. He hesitates and then finishes more quickly.",
  },
  nadia: {
    en: "willow",
    fr: "brise",
    direction:
      "A woman in her thirties, clear light voice. She starts quite directly and grows vulnerable towards the end.",
  },
  rafael: {
    en: "vesper",
    fr: "sillage",
    direction:
      "An older man with a low, slightly grainy voice. Reflective, remembering his brother.",
  },
};
const [directory, ...selected] = process.argv.slice(2);
const jobs = [];
for (const [part, lines] of [
  ["opening", examples],
  ["follow-up", followUps],
]) {
  for (const [name, record] of Object.entries(lines)) {
    for (const lang of ["fr", "en"]) {
      assert(cast[name]?.[lang] && record[lang]);
      jobs.push({
        key: [part, name + "-" + lang].join("/"),
        voice: cast[name][lang],
        text: record[lang],
        instructions:
          name === "violet" && lang === "fr" && part === "opening"
            ? "Jeune femme qui se confie, à bout de forces. Prends ton temps, en particulier pour la toute première phrase. Laisse passer un court silence après « trop » avant de continuer, comme pour reprendre ton souffle."
            : cast[name].direction,
      });
    }
  }
}
assert(
  directory &&
    selected.length &&
    selected.every(
      (key) => key === "--all" || jobs.some((job) => job.key === key),
    ),
  "Supply a fresh destination and opening/violet-fr, follow-up/malik-en or --all",
);
const apiKey = process.env.OPENAI_API_KEY;
if (!apiKey)
  throw Error("Configure the project's OpenAI key in the environment first.");
const model = CLOUD_MODEL_ROLES.speech;
assert(model.startsWith("gpt-live-"));
for (const { key, voice, text, instructions } of jobs) {
  if (!selected.includes("--all") && !selected.includes(key)) continue;
  const file = join(directory, key + ".wav");
  if (existsSync(file)) continue;
  mkdirSync(join(directory, key.split("/")[0]), { recursive: true });
  try {
    const result = await synthesizeLiveSpeech({
      apiKey,
      model,
      voice,
      text,
      instructions,
    });
    writeFileSync(file, result.bytes, { flag: "wx", mode: 0o600 });
    console.log(key, model, voice, "verified");
  } catch (error) {
    if (!/^((speech|live|invalid)_[a-z_]+)$/.test(error?.message ?? ""))
      throw Error("Could not save " + key);
    console.error(key, error.message);
    process.exitCode = 1;
    if (!["speech_text_mismatch", "live_no_speech"].includes(error.message))
      break;
  }
}
