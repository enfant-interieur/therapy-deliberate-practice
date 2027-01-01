import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import Database from "better-sqlite3";
import { applyMigrations } from "./applyMigrations";
import {
  deliberatePracticeEvaluationPromptLocal,
  spokenFrenchRule,
} from "@deliberate/shared";
import { buildTtsCacheKey } from "../src/utils/ttsCache";

const read = (name: string) =>
  readFileSync(new URL(name, import.meta.url), "utf8");
const migration = "0023_spoken_french.sql";

test("a French catalogue upgrade changes the recording key, keeps references, and skips edited lines", async () => {
  const db = new Database(":memory:");
  try {
    applyMigrations(db, "0022_practice_plans.sql");
    db.exec(read("../infra/seed.sql"));
    const line = db
      .prepare("SELECT patient_text FROM task_examples WHERE id = ?")
      .pluck();
    const correct = line.get("ex_dc_3_fr") as string;
    assert.match(correct, /paresseux, égoïste/);
    const previous = correct.replace("paresseux", "paresseux\u00b7se");
    const rewrite = db.prepare(
      "UPDATE task_examples SET patient_text = ? WHERE id = ?",
    );
    rewrite.run(previous, "ex_dc_3_fr");
    rewrite.run("Une révision manuelle.", "ex_dc_4_fr");
    db.exec(`PRAGMA foreign_keys = ON;
      INSERT INTO users(id, email, created_at) VALUES ('learner','learner@example.test',1);
      INSERT INTO practice_sessions(id, user_id, mode, source_task_id, created_at)
        VALUES ('practice','learner','single_task','task_disarming_critic_fr',1);
      INSERT INTO practice_session_items(id, session_id, position, task_id, example_id, target_difficulty, created_at)
        VALUES ('turn','practice',1,'task_disarming_critic_fr','ex_dc_3_fr',3,1);`);
    assert.throws(
      () => rewrite.run(correct, "ex_dc_3_fr"),
      /TASK_EXAMPLE_HISTORY_EXISTS/,
    );
    const sql = read("../../worker/migrations/" + migration);
    db.exec(sql);
    const spoken = db
      .prepare("SELECT patient_text FROM spoken_task_examples WHERE id = ?")
      .pluck();
    assert.equal(spoken.get("ex_dc_3_fr"), correct);
    assert.equal(line.get("ex_dc_3_fr"), previous);
    assert.equal(spoken.get("ex_dc_4_fr"), "Une révision manuelle.");
    assert.equal(
      db
        .prepare(
          "SELECT example_id FROM practice_session_items WHERE id = 'turn'",
        )
        .pluck()
        .get(),
      "ex_dc_3_fr",
    );
    assert.throws(
      () => rewrite.run("A changed line", "ex_dc_3_fr"),
      /TASK_EXAMPLE_HISTORY_EXISTS/,
    );
    const beforeRepeat = db.prepare("SELECT total_changes()").pluck().get();
    db.exec(sql);
    assert.equal(
      db.prepare("SELECT total_changes()").pluck().get(),
      beforeRepeat,
    );
    const key = async (text: string) =>
      (
        await buildTtsCacheKey({
          text,
          model: "test",
          voice: "test",
          format: "wav",
        })
      ).cacheKey;
    assert.notEqual(await key(previous), await key(correct));
  } finally {
    db.close();
  }
});

test("the exercise seed and all French interface and rehearsal text use words that can be read aloud", () => {
  const locales = new URL("../../web/src/locales/fr/", import.meta.url);
  const sources = [
    read("../infra/seed.sql"),
    ...readdirSync(locales)
      .filter((f) => f.endsWith(".json"))
      .map((f) =>
        JSON.stringify(JSON.parse(readFileSync(new URL(f, locales), "utf8"))),
      ),
  ];
  // Keep ordinary punctuation, including spaced separators and French inversions.
  const compactEnding =
    /\p{L}[·•‧⋅∙]\p{L}|\p{L}{2,}(?:[./‐-]|\()(?:e|se|ne|(?<=l.)le|ve|euse|rice|trice|ère|te|ée|eur)s?\)?(?!\p{L})/iu;
  for (const source of sources)
    assert.equal(source.match(compactEnding)?.[0], undefined);
});

test("the standalone and integrated local supervisors use the same single French instruction", () => {
  const pythonPrompt = read("../../../scripts/start_local_ai.py").match(
    /SYSTEM_PROMPT = """([\s\S]*?)"""/,
  )?.[1];
  assert.equal(pythonPrompt, deliberatePracticeEvaluationPromptLocal);
  assert.equal(
    deliberatePracticeEvaluationPromptLocal.split(spokenFrenchRule).length,
    2,
  );
  assert.equal(spokenFrenchRule.match(/[.!?]/g)?.length, 1);
});
