import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import Database from "better-sqlite3";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { attempts, practicePlans, tasks, users } from "../src/db/schema";
import {
  fetchLeaderboardEntries,
  fetchUserProfileStats,
} from "../src/services/leaderboardService";

const setupDb = () => {
  const sqlite = new Database(":memory:");
  sqlite.exec(`
    CREATE TABLE users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      display_name TEXT NOT NULL DEFAULT 'Player',
      bio TEXT,
      is_profile_public INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE tasks (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      skill_domain TEXT NOT NULL,
      base_difficulty INTEGER NOT NULL,
      general_objective TEXT,
      tags TEXT NOT NULL,
      authors TEXT NOT NULL DEFAULT '[]',
      language TEXT NOT NULL DEFAULT 'en',
      is_published INTEGER NOT NULL,
      parent_task_id TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE attempts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      session_id TEXT,
      session_item_id TEXT,
      task_id TEXT NOT NULL,
      example_id TEXT NOT NULL,
      started_at INTEGER NOT NULL,
      completed_at INTEGER,
      audio_ref TEXT,
      transcript TEXT NOT NULL,
      evaluation TEXT NOT NULL,
      overall_pass INTEGER NOT NULL,
      overall_score REAL NOT NULL,
      score_trust TEXT NOT NULL DEFAULT 'cloud_trusted',
      model_info TEXT
    );
  `);
  sqlite.exec(
    readFileSync(
      new URL(
        "../../worker/migrations/0022_practice_plans.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const db = drizzle(sqlite);
  return { db, sqlite };
};

const seedBaseData = async () => {
  const { db } = setupDb();
  const now = Date.now();
  await db.insert(users).values([
    {
      id: "user-1",
      email: "alpha@example.com",
      display_name: "alpha",
      bio: null,
      is_profile_public: 1,
      created_at: now,
    },
    {
      id: "user-2",
      email: "beta@example.com",
      display_name: "beta",
      bio: null,
      is_profile_public: 1,
      created_at: now,
    },
  ]);
  await db.insert(tasks).values([
    {
      id: "task-1",
      slug: "task-1",
      title: "Task 1",
      description: "Task 1",
      skill_domain: "cbt",
      base_difficulty: 2,
      general_objective: null,
      tags: ["a", "b"],
      language: "en",
      is_published: true,
      parent_task_id: null,
      created_at: now,
      updated_at: now,
    },
    {
      id: "task-2",
      slug: "task-2",
      title: "Task 2",
      description: "Task 2",
      skill_domain: "cbt",
      base_difficulty: 2,
      general_objective: null,
      tags: ["b"],
      language: "en",
      is_published: true,
      parent_task_id: null,
      created_at: now,
      updated_at: now,
    },
    {
      id: "task-3",
      slug: "task-3",
      title: "Task 3",
      description: "Task 3",
      skill_domain: "dbt",
      base_difficulty: 2,
      general_objective: null,
      tags: ["c"],
      language: "fr",
      is_published: true,
      parent_task_id: null,
      created_at: now,
      updated_at: now,
    },
  ]);

  await db.insert(attempts).values([
    {
      id: "attempt-1",
      user_id: "user-1",
      session_id: null,
      session_item_id: null,
      task_id: "task-1",
      example_id: "example-1",
      started_at: 90,
      completed_at: 100,
      audio_ref: null,
      transcript: "test",
      evaluation: { overall_score: 2 },
      overall_pass: true,
      overall_score: 2,
      score_trust: "cloud_trusted",
      model_info: null,
    },
    {
      id: "attempt-2",
      user_id: "user-1",
      session_id: null,
      session_item_id: null,
      task_id: "task-1",
      example_id: "example-2",
      started_at: 190,
      completed_at: 200,
      audio_ref: null,
      transcript: "test",
      evaluation: { overall_score: 4 },
      overall_pass: true,
      overall_score: 4,
      score_trust: "cloud_trusted",
      model_info: null,
    },
    {
      id: "attempt-3",
      user_id: "user-1",
      session_id: null,
      session_item_id: null,
      task_id: "task-2",
      example_id: "example-3",
      started_at: 140,
      completed_at: 150,
      audio_ref: null,
      transcript: "test",
      evaluation: { overall_score: 3 },
      overall_pass: true,
      overall_score: 3,
      score_trust: "cloud_trusted",
      model_info: null,
    },
    {
      id: "attempt-4",
      user_id: "user-2",
      session_id: null,
      session_item_id: null,
      task_id: "task-1",
      example_id: "example-4",
      started_at: 170,
      completed_at: 180,
      audio_ref: null,
      transcript: "test",
      evaluation: { overall_score: 5 },
      overall_pass: true,
      overall_score: 5,
      score_trust: "cloud_trusted",
      model_info: null,
    },
    {
      id: "attempt-5",
      user_id: "user-2",
      session_id: null,
      session_item_id: null,
      task_id: "task-2",
      example_id: "example-5",
      started_at: 210,
      completed_at: 220,
      audio_ref: null,
      transcript: "test",
      evaluation: { overall_score: 1 },
      overall_pass: false,
      overall_score: 1,
      score_trust: "cloud_trusted",
      model_info: null,
    },
    {
      id: "attempt-local",
      user_id: "user-2",
      session_id: null,
      session_item_id: null,
      task_id: "task-1",
      example_id: "example-local",
      started_at: 170,
      completed_at: 180,
      audio_ref: null,
      transcript: "local test",
      evaluation: { overall_score: 100 },
      overall_pass: true,
      overall_score: 100,
      score_trust: "local_unverified",
      model_info: null,
    },
  ]);

  return db;
};

test("fetchLeaderboardEntries aggregates trusted latest attempts and ignores a same-time local score", async () => {
  const db = await seedBaseData();
  const entries = await fetchLeaderboardEntries(db, {
    tags: ["b"],
    skillDomain: "cbt",
    language: "en",
    limit: 50,
  });

  assert.equal(entries.length, 2);
  assert.equal(entries[0].user_id, "user-1");
  assert.equal(entries[0].display_name, "alpha");
  assert.equal(entries[0].score, 3.5);
  assert.equal(entries[0].played, 2);
  assert.equal(entries[0].last_active_at, 200);

  assert.equal(entries[1].user_id, "user-2");
  assert.equal(entries[1].score, 3);
  assert.equal(entries[1].played, 2);
  assert.equal(entries[1].last_active_at, 220);
});

test("leaderboards only add the public portrait and still include learners without a plan", async () => {
  const db = await seedBaseData();
  await db
    .insert(practicePlans)
    .values({
      userId: "user-1",
      revision: 1,
      portrait: 0,
      weeklyGoal: 18,
      saved: ["private-task-1"],
      queue: ["private-task-2"],
    });
  const query = { tags: [], skillDomain: null, language: null, limit: 50 };
  const entries = await fetchLeaderboardEntries(db, query);
  const first = entries.find((entry) => entry.user_id === "user-1");
  assert.equal(first?.portrait, 0);
  assert.equal(
    entries.find((entry) => entry.user_id === "user-2")?.portrait,
    null,
  );
  assert.deepEqual(Object.keys(first!).sort(), [
    "display_name",
    "last_active_at",
    "played",
    "portrait",
    "score",
    "user_id",
  ]);
  assert.doesNotMatch(JSON.stringify(entries), /private-task|weeklyGoal|@/);
  await db
    .update(users)
    .set({ is_profile_public: false })
    .where(eq(users.id, "user-1"));
  const hidden = await fetchLeaderboardEntries(db, query);
  assert.deepEqual(
    hidden.map((entry) => entry.user_id),
    ["user-2"],
  );
  assert.equal(hidden[0].portrait, null);
});

test("fetchLeaderboardEntries returns empty when no tasks match", async () => {
  const db = await seedBaseData();
  const entries = await fetchLeaderboardEntries(db, {
    tags: ["missing"],
    skillDomain: "cbt",
    language: "en",
    limit: 50,
  });

  assert.equal(entries.length, 0);
});

test("fetchUserProfileStats ignores local scores that share a trusted completion time", async () => {
  const db = await seedBaseData();
  const stats = await fetchUserProfileStats(db, "user-2");

  assert.equal(stats.average_score, 3);
  assert.equal(stats.tasks_played, 2);
  assert.equal(stats.last_active_at, 220);
});

test("private learners are excluded before ranking and no email fallback is exposed", async () => {
  const db = await seedBaseData();
  await db
    .update(users)
    .set({ is_profile_public: false })
    .where(eq(users.id, "user-1"));
  await db
    .update(users)
    .set({ display_name: " " })
    .where(eq(users.id, "user-2"));
  const entries = await fetchLeaderboardEntries(db, {
    tags: [],
    skillDomain: null,
    language: null,
    limit: 1,
  });
  assert.equal(entries.length, 1);
  assert.equal(entries[0].user_id, "user-2");
  assert.equal(entries[0].display_name, "Anonymous");
  assert.doesNotMatch(JSON.stringify(entries), /alpha|beta|@/);
});

test("large published catalogues and tag filters keep the correct scores without treating wildcard characters as tags", async () => {
  const db = await seedBaseData();
  await db.insert(tasks).values(
    Array.from({ length: 140 }, (_, i) => ({
      id: "more-" + i,
      slug: "more-" + i,
      title: "Exercise",
      description: "More exercises",
      skill_domain: "cbt",
      base_difficulty: 2,
      language: "en",
      is_published: true,
      tags: ["b"],
      created_at: i,
      updated_at: i,
    })),
  );
  const query = {
    tags: [...Array.from({ length: 120 }, (_, i) => "unused-" + i), "B"],
    skillDomain: "cbt",
    language: "en",
    limit: 50,
  };
  const entries = await fetchLeaderboardEntries(db, query);
  assert.deepEqual(
    entries.map(({ user_id, played, score }) => [user_id, played, score]),
    [
      ["user-1", 2, 3.5],
      ["user-2", 2, 3],
    ],
  );
  assert.equal((await fetchUserProfileStats(db, "user-2")).average_score, 3);
  assert.deepEqual(
    await fetchLeaderboardEntries(db, { ...query, tags: ["%", "_"] }),
    [],
  );
});
