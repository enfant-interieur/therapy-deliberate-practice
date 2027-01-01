import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { dayNumber, emptyProgress, practicePoints } from "@deliberate/shared";
import { createApiApp } from "../src/app";
import { ensureSchema } from "../src/db/init";
import { createSqliteDb } from "../src/db/sqlite";
import {
  attempts,
  practiceActivity,
  taskExamples,
  tasks,
  users,
} from "../src/db/schema";
import { recordProgress, readProgress } from "../src/services/progressService";
import { createAuthTestEnv, createManagedSessionHeaders } from "./authFixture";

function fixture() {
  const dir = mkdtempSync(path.join(tmpdir(), "practice-xp-"));
  const file = path.join(dir, "progress.sqlite");
  ensureSchema(file);
  const db = createSqliteDb(file);
  const env = createAuthTestEnv();
  const app = createApiApp({
    env,
    db,
    tts: {
      storage: {
        headObject: async () => ({ exists: false }),
        putObject: async () => ({}),
        getObject: async () => ({
          body: new Uint8Array(),
          contentType: "audio/mpeg",
        }),
      },
    },
  });
  return {
    env,
    db,
    app,
    close: () => rmSync(dir, { force: true, recursive: true }),
  };
}
const people = ["learner", "visitor"].map((id) => ({
  id,
  email: id + "@example.com",
  display_name: id,
  created_at: 1,
}));

test("private progress rejects spoofed accounts, extra fields, point amounts, stale days and repeated slots", async (t) => {
  const { env, db, app, close } = fixture();
  t.after(close);
  await db.insert(users).values(people);
  const url = "/api/v1/me/progress";
  const credentials = await createManagedSessionHeaders(db, env, "learner");
  const headers = {
    ...credentials,
    "X-Practice-Owner": "learner",
    "Content-Type": "application/json",
  };
  const day = dayNumber(new Date());
  const marker = { day, activity: "listen", slot: 1 };
  const post = (payload: unknown, h = headers) =>
    app.request(url, {
      method: "POST",
      headers: h,
      body: JSON.stringify(payload),
    });
  assert.equal((await app.request(url)).status, 401);
  assert.equal((await app.request(url, { headers: credentials })).status, 403);
  assert.equal(
    (await post(marker, { ...headers, "X-Practice-Owner": "visitor" })).status,
    403,
  );
  assert.equal(
    (await post(marker, { ...headers, "Content-Type": "text/plain" })).status,
    415,
  );
  assert.equal(
    (await post(marker, { ...headers, Origin: "https://other.example" }))
      .status,
    403,
  );
  assert.equal(
    (await post(marker, { ...headers, "Sec-Fetch-Site": "cross-site" })).status,
    403,
  );
  assert.equal((await post({ ...marker, text: "x".repeat(1024) })).status, 413);
  for (const invalid of [
    { xp: 5000 },
    { userId: "visitor" },
    { responses: 1 },
    { transcript: "abc" },
    { activity: "payment" },
    { activity: "__proto__" },
    { activity: "toString" },
    { slot: 0 },
    { slot: 1.5 },
    { slot: 13 },
    { activity: "goal", slot: 2 },
  ]) {
    assert.equal((await post({ ...marker, ...invalid })).status, 400);
  }
  for (const badDay of [day - 1, day + 1]) {
    const expired = await post({ ...marker, day: badDay });
    assert.equal(expired.status, 409);
    assert.deepEqual(await expired.json(), emptyProgress(day));
  }
  const skipped = await post({ ...marker, slot: 2 });
  assert.deepEqual(await skipped.json(), emptyProgress(day));
  const results = await Promise.all(
    Array.from({ length: 4 }, () => post(marker)),
  );
  for (const result of results) {
    assert.equal(result.status, 200);
    assert.match(
      result.headers.get("Cache-Control") ?? "",
      /private, no-store/,
    );
    assert.deepEqual(await result.json(), {
      ...emptyProgress(day),
      today: { listen: 1 },
      total: { listen: 1 },
    });
  }
  for (const slot of [2, 2, 1, 4, 2]) await post({ ...marker, slot });
  const saved = await (await app.request(url, { headers })).json();
  assert.deepEqual(saved, {
    ...emptyProgress(day),
    today: { listen: 2 },
    total: { listen: 2 },
  });
  assert.deepEqual(await readProgress(db, "visitor", day), emptyProgress(day));
  await recordProgress(
    db,
    "learner",
    { day: day + 1, slot: 1, activity: "listen" },
    day + 1,
  );
  await recordProgress(
    db,
    "learner",
    { day, slot: 1, activity: "listen" },
    day + 1,
  );
  assert.deepEqual(await readProgress(db, "learner", day + 1), {
    ...emptyProgress(day + 1),
    today: { listen: 1 },
    total: { listen: 3 },
  });
  assert.equal((await db.select().from(practiceActivity)).length, 1);
  await db.delete(users).where(eq(users.id, "learner"));
  assert.equal((await db.select().from(practiceActivity)).length, 0);
});

test("completed responses include existing practice across providers, independent of score and without content", async (t) => {
  const { db, close } = fixture();
  t.after(close);
  await db.insert(users).values(people);
  const task = {
    id: "ex",
    slug: "ex",
    title: "Private exercise",
    description: "Private description",
    skill_domain: "reflection",
    base_difficulty: 2,
    tags: [],
    language: "en",
    is_published: true,
    created_at: 1,
    updated_at: 1,
  };
  await db.insert(tasks).values(task);
  await db.insert(taskExamples).values({
    id: "example",
    task_id: "ex",
    difficulty: 2,
    patient_text: "Private",
    language: "en",
    created_at: 1,
    updated_at: 1,
  });
  const attempt = {
    user_id: "learner",
    task_id: "ex",
    example_id: "example",
    started_at: 1,
    transcript: "sensitive transcript",
    evaluation: {},
    overall_pass: false,
    overall_score: 1,
  };
  await db.insert(attempts).values([
    { ...attempt, id: "old", completed_at: 2, score_trust: "cloud_trusted" },
    {
      ...attempt,
      id: "new",
      completed_at: null,
      score_trust: "local_unverified",
    },
    {
      ...attempt,
      user_id: "visitor",
      id: "elsewhere",
      overall_score: 5,
      overall_pass: true,
      completed_at: 2,
    },
  ]);
  const previous = await readProgress(db, "learner", 1);
  assert.deepEqual(previous, {
    ...emptyProgress(1),
    responses: 1,
    exercises: 1,
  });
  assert.equal(practicePoints(previous), 50);
  await db
    .update(attempts)
    .set({ completed_at: 3 })
    .where(eq(attempts.id, "new"));
  const final = await readProgress(db, "learner", 1);
  assert.deepEqual(final, { ...emptyProgress(1), responses: 2, exercises: 1 });
  assert.equal(practicePoints(final), 85);
  assert.equal(practicePoints(await readProgress(db, "visitor", 1)), 50);
});
