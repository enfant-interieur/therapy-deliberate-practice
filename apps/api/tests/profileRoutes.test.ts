import {
  TEST_AUTH_SECRET,
  createAuthTestEnv,
  createManagedSessionHeaders,
} from "./authFixture";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { test } from "node:test";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { createApiApp } from "../src/app";
import { ensureSchema } from "../src/db/init";
import {
  users,
  tasks,
  taskExamples,
  taskCriteria,
  attempts,
  minigameSessions,
} from "../src/db/schema";
import { createSqliteDb } from "../src/db/sqlite";
import { resolveEnv } from "../src/env";
import { computeStreaks } from "../src/services/profileInsightsService";

test("active streaks count distinct UTC days and expire after a missed day without losing the best streak", () => {
  const day = 86_400_000;
  const today = Date.UTC(2026, 11, 31);
  const recent = [today - 1, today - 2 * day, today - day, today - 3 * day];
  assert.deepEqual(computeStreaks([], today), { best: 0, current: 0 });
  assert.deepEqual(computeStreaks(recent, today + day - 1), {
    best: 3,
    current: 3,
  });
  assert.deepEqual(computeStreaks(recent, today + day), {
    best: 3,
    current: 0,
  });
  assert.deepEqual(
    computeStreaks([...recent, today + day, today + 5 * day], today + day),
    { best: 3, current: 1 },
  );
});

const authHeaders = async (
  db: Parameters<typeof createManagedSessionHeaders>[0],
  userId: string,
) => ({
  ...(await createManagedSessionHeaders(db, createAuthTestEnv(), userId)),
  "Content-Type": "application/json",
});

test("profile routes enforce ownership and validation and persist a save across reload", async () => {
  const testDirectory = path.dirname(fileURLToPath(import.meta.url));
  const tempDirectory = await mkdtemp(
    path.join(testDirectory, "tmp-profile-routes-"),
  );
  const dbPath = path.join(tempDirectory, "test.sqlite");
  ensureSchema(dbPath);
  const db = createSqliteDb(dbPath);
  const app = createApiApp({
    env: resolveEnv({
      ENV: "test",
      AUTH_SECRET: TEST_AUTH_SECRET,
      AUTH_BASE_URL: "http://localhost",
    }),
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

  try {
    const now = Date.now();
    await db.insert(users).values([
      {
        id: "profile-owner",
        email: "profile-owner@example.com",
        display_name: "Original owner",
        bio: "Original biography.",
        created_at: now,
      },
      {
        id: "other-user",
        email: "other-user@example.com",
        display_name: "Other user",
        bio: "Must remain unchanged.",
        created_at: now + 1,
      },
    ]);

    const unauthenticated = await app.request("/api/v1/me/profile", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost",
      },
      body: JSON.stringify({
        displayName: "Unauthorized edit",
        bio: null,
      }),
    });
    assert.equal(unauthenticated.status, 401);

    const session = await authHeaders(db, "profile-owner");
    const ownerHeaders = { ...session, "X-Practice-Owner": "profile-owner" };
    const expected = {
      displayName: "Original owner",
      bio: "Original biography.",
      isPublicProfile: false,
    };
    const wrongSession = await authHeaders(db, "other-user");
    const switched = { ...wrongSession, "X-Practice-Owner": "profile-owner" };
    const profilePath = "/api/v1/me/profile";
    const put = (headers: HeadersInit, body: unknown) =>
      app.request(profilePath, {
        method: "PUT",
        headers,
        body: JSON.stringify(body),
      });
    for (const headers of [session, switched]) {
      const mismatch = await put(headers, {
        displayName: "Stale draft",
        isPublicProfile: true,
        expected,
      });
      assert.equal(mismatch.status, 403);
      assert.match(mismatch.headers.get("cache-control") ?? "", /no-store/);
    }
    const crossRead = await app.request("/api/v1/me", { headers: switched });
    assert.equal(crossRead.status, 403);
    assert.equal(
      (
        await put(ownerHeaders, {
          displayName: "No baseline",
          isPublicProfile: true,
        })
      ).status,
      400,
    );
    const invalidDisplayName = await app.request("/api/v1/me/profile", {
      method: "PUT",
      headers: ownerHeaders,
      body: JSON.stringify({
        expected,
        displayName: "x",
        bio: "Valid biography.",
      }),
    });
    assert.equal(invalidDisplayName.status, 400);

    const invalidBio = await app.request("/api/v1/me/profile", {
      method: "PUT",
      headers: ownerHeaders,
      body: JSON.stringify({
        expected,
        displayName: "Valid owner",
        bio: "a".repeat(161),
      }),
    });
    assert.equal(invalidBio.status, 400);

    const afterInvalid = await db
      .select()
      .from(users)
      .where(eq(users.id, "profile-owner"));
    assert.equal(afterInvalid[0]?.display_name, "Original owner");
    assert.equal(afterInvalid[0]?.bio, "Original biography.");

    const saved = await app.request("/api/v1/me/profile", {
      method: "PUT",
      headers: ownerHeaders,
      body: JSON.stringify({
        id: "other-user",
        expected,
        displayName: "  Updated owner  ",
        bio: "  Practising deliberate reflection.  ",
      }),
    });
    assert.equal(saved.status, 200);
    assert.deepEqual(await saved.json(), {
      ok: true,
      display_name: "Updated owner",
      bio: "Practising deliberate reflection.",
      is_profile_public: false,
    });

    const reloaded = await app.request("/api/v1/me", {
      headers: ownerHeaders,
    });
    assert.equal(reloaded.status, 200);
    const reloadedBody = await reloaded.json();
    assert.deepEqual(
      {
        display_name: reloadedBody.display_name,
        bio: reloadedBody.bio,
      },
      {
        display_name: "Updated owner",
        bio: "Practising deliberate reflection.",
      },
    );

    const other = await db
      .select()
      .from(users)
      .where(eq(users.id, "other-user"));
    assert.equal(other[0]?.display_name, "Other user");
    assert.equal(other[0]?.bio, "Must remain unchanged.");

    assert.equal(other[0]?.is_profile_public, false);
    const snapshot = {
      displayName: "Updated owner",
      bio: "Practising deliberate reflection.",
      isPublicProfile: false,
    };
    // The previous biography cannot be overwritten or made public by a stale tab.
    assert.equal(
      (
        await put(ownerHeaders, {
          ...expected,
          isPublicProfile: true,
          expected,
        })
      ).status,
      409,
    );
    const publish = await put(ownerHeaders, {
      ...snapshot,
      isPublicProfile: true,
      expected: snapshot,
    });
    assert.equal(publish.status, 200);
    const shared = { ...snapshot, isPublicProfile: true };
    const edit = await put(ownerHeaders, {
      displayName: shared.displayName,
      bio: null,
      expected: shared,
    });
    assert.equal(edit.status, 200);
    assert.deepEqual(await edit.json(), {
      ok: true,
      display_name: shared.displayName,
      bio: null,
      is_profile_public: true,
    });
    const cleared = { ...shared, bio: null };
    const hide = await put(ownerHeaders, {
      displayName: shared.displayName,
      isPublicProfile: false,
      expected: cleared,
    });
    assert.equal(hide.status, 200);
    for (const fields of [{}, { isPublicProfile: true }]) {
      const stale = await put(ownerHeaders, {
        ...fields,
        displayName: shared.displayName,
        bio: "Stale biography",
        expected: cleared,
      });
      assert.equal(stale.status, 409);
      assert.deepEqual(await stale.json(), { error: "profile_conflict" });
    }
    const afterConflict = await app.request("/api/v1/me", {
      headers: ownerHeaders,
    });
    assert.match(afterConflict.headers.get("cache-control") ?? "", /no-store/);
    const profile = await afterConflict.json();
    assert.equal(profile.bio, null);
    assert.equal(profile.is_profile_public, false);
    const restore = await put(ownerHeaders, {
      ...snapshot,
      expected: { ...cleared, isPublicProfile: false },
    });
    assert.equal(restore.status, 200);
    const viewer = wrongSession;
    const path = "/api/v1/profiles/profile-owner";
    assert.equal((await app.request(path, { headers: viewer })).status, 403);
    const newcomer = await authHeaders(db, "new-learner");
    const newcomerRecord = await app.request("/api/v1/me", {
      headers: newcomer,
    });
    assert.equal((await newcomerRecord.json()).is_profile_public, false);
    await db
      .update(users)
      .set({ is_profile_public: true })
      .where(eq(users.id, "profile-owner"));
    for (const [index, kind] of ["shared", "local", "unpublished"].entries()) {
      await db.insert(tasks).values({
        id: kind,
        slug: kind,
        title: kind,
        description: kind,
        skill_domain: kind,
        base_difficulty: 3,
        is_published: kind !== "unpublished",
        tags: [kind],
        created_at: now,
        updated_at: now,
      });
      await db.insert(taskExamples).values({
        id: kind,
        task_id: kind,
        patient_text: "private cue",
        difficulty: 3,
        created_at: now,
        updated_at: now,
      });
      await db.insert(attempts).values({
        id: kind,
        user_id: "profile-owner",
        task_id: kind,
        example_id: kind,
        started_at: now,
        completed_at: now + 100 + index,
        transcript: "private reply",
        evaluation: {},
        overall_score: index + 1,
        overall_pass: false,
        score_trust: kind === "local" ? "local_unverified" : "cloud_trusted",
      });
    }
    const planPath = "/api/v1/me/practice-plan";
    const planHeaders = {
      ...ownerHeaders,
      "X-Practice-Owner": "profile-owner",
    };
    const firstPlan = {
      revision: 0,
      portrait: 0,
      weeklyGoal: 5,
      queue: ["shared", "local"],
      saved: ["local", "shared"],
    };
    const savePlan = (payload: unknown, headers = planHeaders) =>
      app.request(planPath, {
        method: "PUT",
        headers,
        body: JSON.stringify(payload),
      });
    assert.equal((await app.request(planPath)).status, 401);
    assert.equal(
      (
        await app.request(planPath, {
          headers: { ...viewer, "X-Practice-Owner": "profile-owner" },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await savePlan(firstPlan, {
          ...viewer,
          "X-Practice-Owner": "profile-owner",
        })
      ).status,
      403,
    );
    const fresh = await app.request(planPath, { headers: planHeaders });
    assert.match(fresh.headers.get("cache-control") ?? "", /no-store/);
    assert.deepEqual(await fresh.json(), {
      revision: 0,
      portrait: null,
      weeklyGoal: null,
      queue: [],
      saved: [],
    });
    for (const changes of [
      { revision: -1 },
      { revision: 2.5 },
      { userId: "other-user" },
      { portrait: 32 },
      { portrait: "file" },
      { weeklyGoal: 0 },
      { weeklyGoal: 36 },
      { saved: ["local", "local"] },
      { queue: ["shared", "shared"] },
      { queue: ["../local"] },
      { queue: Array.from({ length: 25 }, (_, i) => String(i)) },
      { saved: Array.from({ length: 101 }, (_, i) => String(i)) },
    ]) {
      assert.equal((await savePlan({ ...firstPlan, ...changes })).status, 400);
    }
    for (const missing of ["unpublished", "unknown"])
      assert.equal(
        (await savePlan({ ...firstPlan, saved: [missing] })).status,
        422,
      );
    const savedPlan = { ...firstPlan, revision: 1 };
    assert.deepEqual(await (await savePlan(firstPlan)).json(), savedPlan);
    assert.equal((await savePlan(firstPlan)).status, 409);
    const changed = { ...savedPlan, portrait: 31, queue: ["local", "shared"] };
    assert.deepEqual(await (await savePlan(changed)).json(), {
      ...changed,
      revision: 2,
    });
    assert.equal((await savePlan(savedPlan)).status, 409);
    assert.deepEqual(
      await (await app.request(planPath, { headers: planHeaders })).json(),
      { ...changed, revision: 2 },
    );
    assert.deepEqual(
      (
        await (
          await app.request(planPath, {
            headers: { ...viewer, "X-Practice-Owner": "other-user" },
          })
        ).json()
      ).saved,
      [],
    );
    await db.insert(minigameSessions).values({
      id: "private-session",
      user_id: "profile-owner",
      game_type: "ffa",
      visibility_mode: "private",
      task_selection: {},
      settings: {},
      created_at: now,
    });
    await db.insert(minigameSessions).values(
      Array.from({ length: 200 }, (_, i) => ({
        id: "private-session-" + i,
        user_id: "profile-owner",
        game_type: "ffa" as const,
        visibility_mode: "private" as const,
        task_selection: {},
        settings: {},
        created_at: now - i - 1,
      })),
    );
    const personal = await app.request(path + "?view=personal", {
      headers: ownerHeaders,
    });
    assert.equal(personal.status, 200);
    const ownerInsights = (await personal.json()).profile.insights;
    assert.equal(ownerInsights.practice_summary.total_attempts, 3);
    assert.equal(ownerInsights.minigame_summary.sessions_hosted, 200);
    assert.equal(ownerInsights.minigame_summary.recent_sessions.length, 4);
    assert.equal(
      ownerInsights.minigame_summary.recent_sessions[0].session_id,
      "private-session",
    );
    for (const headers of [viewer, ownerHeaders]) {
      const shared = await app.request(
        path + (headers === viewer ? "?view=personal" : ""),
        { headers },
      );
      assert.equal(shared.status, 200);
      const payload = await shared.json();
      assert.equal(payload.profile.portrait, 31);
      assert.doesNotMatch(
        JSON.stringify(payload),
        /"(saved|queue|weeklyGoal|revision)":/,
      );
      assert.equal(payload.profile.insights.practice_summary.total_attempts, 1);
      assert.equal(
        payload.profile.insights.minigame_summary.recent_sessions.length,
        0,
      );
      assert.deepEqual(payload.profile.insights.skill_domain_breakdown, [
        { label: "shared", average_score: 1, attempts: 1 },
      ]);
      assert.equal(payload.profile.stats.average_score, 1);
      assert.doesNotMatch(
        JSON.stringify(payload),
        /private-session|private cue|private reply|unpublished|@example/,
      );
    }
    await db.insert(taskCriteria).values({
      id: "listen",
      task_id: "shared",
      label: "Listen",
      description: "Listen for emotion",
      sort_order: 1,
    });
    await db
      .update(attempts)
      .set({
        evaluation: {
          transcript: { text: "private reply" },
          criterion_scores: [
            {
              criterion_id: "listen",
              score: 2,
              rationale_short: "A short reflection",
              evidence_quotes: ["private quote"],
            },
            {
              criterion_id: "retired",
              score: 4,
              rationale_short: "retired material",
            },
          ],
        },
      })
      .where(eq(attempts.id, "shared"));
    const details = "/api/v1/me/attempts/shared/feedback";
    assert.equal((await app.request(details)).status, 401);
    assert.equal(
      (
        await app.request(details, {
          headers: { ...viewer, "X-Practice-Owner": "other-user" },
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await app.request("/api/v1/me/attempts/unpublished/feedback", {
          headers: planHeaders,
        })
      ).status,
      404,
    );
    const feedback = await app.request(details, { headers: planHeaders });
    assert.match(feedback.headers.get("cache-control") ?? "", /no-store/);
    assert.deepEqual(await feedback.json(), {
      id: "shared",
      exampleId: "shared",
      taskId: "shared",
      criteria: [
        {
          id: "listen",
          label: "Listen",
          score: 2,
          rationale: "A short reflection",
        },
      ],
    });
    const retry = (
      headers: typeof ownerHeaders,
      payload: Record<string, unknown> = {},
    ) =>
      app.request("/api/v1/sessions/start", {
        method: "POST",
        headers,
        body: JSON.stringify({
          task_id: "shared",
          mode: "single_task",
          item_count: 1,
          retry_attempt_id: "shared",
          ...payload,
        }),
      });
    assert.equal((await retry(viewer)).status, 404);
    assert.equal(
      (await retry(ownerHeaders, { retry_attempt_id: "local" })).status,
      404,
    );
    assert.equal(
      (
        await retry(ownerHeaders, {
          retry_attempt_id: "unpublished",
          task_id: "unpublished",
        })
      ).status,
      404,
    );
    assert.equal((await retry(ownerHeaders, { item_count: 2 })).status, 400);
    assert.equal(
      (await retry(ownerHeaders, { mode: "mixed_set" })).status,
      400,
    );
    const repeated = await retry(ownerHeaders);
    assert.equal(repeated.status, 200);
    const items = (await repeated.json()).items;
    assert.equal(items.length, 1);
    assert.equal(items[0].example_id, "shared");
    assert.equal(items[0].target_difficulty, 3);
    assert.equal((await db.select().from(attempts)).length, 3);
    await db
      .update(tasks)
      .set({ is_published: false })
      .where(eq(tasks.id, "local"));
    const filtered = await (
      await app.request(planPath, { headers: planHeaders })
    ).json();
    assert.deepEqual(filtered.saved, ["shared"]);
    assert.deepEqual(filtered.queue, ["shared"]);
    await db
      .update(users)
      .set({ is_profile_public: false })
      .where(eq(users.id, "profile-owner"));
    assert.equal(
      (await app.request(path + "?view=personal", { headers: viewer })).status,
      403,
    );
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});
