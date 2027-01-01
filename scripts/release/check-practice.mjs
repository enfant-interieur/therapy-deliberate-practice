import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { unstable_splitSqlQuery as statements } from "wrangler";
import { randomBytes } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { chromium, webkit } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import { fileURLToPath } from "node:url";
import { createD1Db } from "../../apps/api/src/db/d1.ts";
import { resolveEnv } from "../../apps/api/src/env.ts";
import { createManagedSession } from "../../apps/api/tests/authFixture.ts";

// Run after the production build. All accounts and data live only in this
// Miniflare instance. Block outbound requests from the browser and Worker.
const src = fileURLToPath(new URL("../..", import.meta.url));
const host = "127.0.0.1",
  port = 8724,
  origin = "http://" + host + ":" + port;
const bindings = {
  ENV: "test",
  AUTH_BASE_URL: origin,
  AUTH_SECRET: randomBytes(40).toString("hex"),
  STUDIO_CREDITS_MODE: "webhook_only",
  BYPASS_ADMIN_AUTH: "false",
  AUTH_EMAIL_ENABLED: "false",
};
const ext = [];
const mf = new Miniflare(
  convertV4MiniflareOptions({
    host,
    port,
    modules: true,
    scriptPath: src + "/apps/worker/dist/index.js",
    compatibilityDate: "2026-10-01",
    compatibilityFlags: ["nodejs_compat"],
    bindings,
    d1Databases: { DB: "quoti-local-only" },
    r2Buckets: { deliberate_practice_audio: "quoti-local-audio" },
    assets: {
      directory: src + "/apps/web/dist",
      binding: "ASSETS",
      run_worker_first: true,
      routerConfig: { has_user_worker: true },
      assetConfig: { not_found_handling: "single-page-application" },
    },
    outboundService: async (req) => {
      ext.push(new URL(req.url).hostname);
      return new Response("Offline", { status: 502 });
    },
  }),
);
try {
  const db = await mf.getD1Database("DB");
  const dir = src + "/apps/worker/migrations";
  const files = (await readdir(dir)).filter((n) => n.endsWith(".sql")).sort();
  for (const name of files) {
    const sql = await readFile(dir + "/" + name, "utf8");
    const migrations = statements(sql).filter(
      (q) => q.trim() && !/^\s*PRAGMA foreign_keys/i.test(q),
    );
    try {
      await db.batch(migrations.map((q) => db.prepare(q)));
    } catch (e) {
      console.error("Migration", name, migrations.length);
      throw e;
    }
  }
  console.log("Applied", files.length, "migrations through", files.at(-1));
  const tasks = Array.from({ length: 12 }, (_, i) => {
    const fr = i % 2 === 1;
    return {
      id: i === 1 ? "task_disarming_critic_fr" : "exercise-" + i,
      slug: "exercise-" + i,
      title: (fr ? "Demander un retour " : "Ask for feedback ") + i,
      description: fr ? "Posez une question ouverte." : "Use an open question.",
      skill_domain: fr ? "Facteurs communs" : "Common factors",
      base_difficulty: (i % 5) + 1,
      general_objective: null,
      tags: [],
      language: fr ? "fr" : "en",
    };
  });
  await db.batch(
    tasks.map((t, i) =>
      db
        .prepare(
          "INSERT INTO tasks (id,slug,title,description,skill_domain,base_difficulty,general_objective,tags,is_published,created_at,updated_at,language) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
        )
        .bind(
          t.id,
          t.slug,
          t.title,
          t.description,
          t.skill_domain,
          t.base_difficulty,
          t.general_objective,
          JSON.stringify(t.tags),
          1,
          Date.now() - i,
          Date.now() - i,
          t.language,
        ),
    ),
  );
  const app = createD1Db(db),
    env = resolveEnv(bindings);
  const user = await createManagedSession(app, env, "local-sample", {
    name: "Mara Sample",
    email: "fictional@example.com",
  });
  const second = await createManagedSession(app, env, "local-second");
  const headers = user.headers;
  const api = async (path, init = {}, expected = 200) => {
    // An intentional 403 can close a connection before the Worker reads a
    // rejected request body. Do not reuse that socket for the next learner.
    const requestHeaders = new Headers(init.headers ?? headers);
    requestHeaders.set("Connection", "close");
    const r = await fetch(origin + path, { ...init, headers: requestHeaders });
    if (r.status !== expected)
      throw new Error(path + " got " + r.status + " expected " + expected);
    return r.json();
  };
  const home = await fetch(origin + "/");
  const html = await home.text();
  assert.equal(home.status, 200);
  assert.ok(html.includes("Quoti"));
  console.log("Home", home.status, html.length);
  const list = await api("/api/v1/tasks?published=1&limit=50", { headers: {} });
  console.log("Published", list.length);
  assert.equal(list.length, tasks.length);
  const me = await api("/api/v1/me");
  const planPath = "/api/v1/me/practice-plan";
  const actor = {
    ...headers,
    "X-Practice-Owner": me.id,
    "Content-Type": "application/json",
  };
  // Exercise the same view, request validation and D1 conflict handling as production.
  const line =
    "C’est comme s’il y avait une voix qui énumère tout ce qui ne va pas chez moi. Elle dit que je suis paresseux, égoïste et une déception.";
  await db
    .prepare(
      "INSERT INTO task_examples(id,task_id,language,difficulty,patient_text,created_at,updated_at) VALUES ('ex_dc_3_fr',?,'fr',3,?,1,1)",
    )
    .bind(tasks[1].id, line.replace("paresseux", "paresseux\u00b7se"))
    .run();
  const published = await api("/api/v1/tasks/" + tasks[1].id + "/examples", {
    headers: {},
  });
  assert.equal(published[0].patient_text, line);

  const xpPath = "/api/v1/me/progress";
  const initial = await api(xpPath, { headers: actor });
  const listen = {
    method: "POST",
    headers: actor,
    body: JSON.stringify({ day: initial.day, activity: "listen", slot: 1 }),
  };
  const credited = await api(xpPath, listen);
  assert.equal(credited.total.listen, 1);
  assert.deepEqual(await api(xpPath, listen), credited);
  await api(xpPath, { headers: { ...actor, ...second.headers } }, 403);
  await api(xpPath, { headers: {} }, 401);
  const other = await api(xpPath, {
    headers: { ...second.headers, "X-Practice-Owner": "local-second" },
  });
  assert.deepEqual(other.total, {});
  const plan = await api(planPath, { headers: actor });
  const selection = {
    ...plan,
    saved: [tasks[5].id],
    queue: [tasks[8].id],
    portrait: 5,
    weeklyGoal: 5,
  };
  const updated = await api(planPath, {
    headers: actor,
    method: "PUT",
    body: JSON.stringify(selection),
  });
  assert.equal(updated.revision, 1);
  assert.deepEqual(await api(planPath, { headers: actor }), updated);
  await api(
    planPath,
    { headers: actor, method: "PUT", body: JSON.stringify(selection) },
    409,
  );
  await api(planPath, { headers: { ...actor, ...second.headers } }, 403);
  await api(planPath, { headers: {} }, 401);
  await api("/api/v1/profiles/" + me.id, { headers: second.headers }, 403);
  console.log(
    "Plan persistence, stale writes, user separation and private profile verified.",
  );
  await browserChecks({ tasks, user });
  const afterBrowser = await api(xpPath, { headers: actor });
  assert.equal(afterBrowser.total.exercise, 1);
  assert.equal(afterBrowser.total.queue, 1);
  assert.equal(afterBrowser.total.save, 1);
  assert.equal(afterBrowser.total.listen, 1);
  assert.equal(afterBrowser.responses, 0);
  const afterTabs = await api("/api/v1/me");
  assert.equal(afterTabs.is_profile_public, false);
  assert.equal(afterTabs.bio, me.bio);
  await api("/api/v1/profiles/" + me.id, { headers: second.headers }, 403);
  await api(
    "/api/v1/me/profile",
    {
      headers: { ...actor, ...second.headers },
      method: "PUT",
      body: JSON.stringify({
        displayName: me.display_name,
        isPublicProfile: true,
        expected: {
          displayName: me.display_name,
          bio: me.bio,
          isPublicProfile: false,
        },
      }),
    },
    403,
  );
  assert.equal(
    (await api("/api/v1/me", { headers: second.headers })).is_profile_public,
    false,
  );
  // Cross D1's variable limit without binding each session ID separately.
  const count = 120;
  for (let start = 0; start < count; start += 30) {
    const rows = Array.from({ length: 30 }, (_, i) => start + i);
    await db.batch(
      rows.flatMap((i) => [
        db
          .prepare(
            "INSERT INTO practice_sessions(id,user_id,mode,source_task_id,created_at) VALUES (?,?,'single_task',?,?)",
          )
          .bind("round-" + i, me.id, tasks[0].id, i),
        db
          .prepare(
            "INSERT INTO minigame_sessions(id,user_id,game_type,visibility_mode,task_selection,settings,created_at) VALUES (?,?,'ffa','normal','{}','{}',?)",
          )
          .bind("game-" + i, me.id, i),
      ]),
    );
  }
  const sessions = "/api/v1/sessions?task_id=" + tasks[0].id;
  const games = "/api/v1/minigames/sessions";
  assert.equal((await api(sessions)).length, count);
  assert.equal((await api(games)).sessions.length, count);
  assert.equal((await api(sessions, { headers: second.headers })).length, 0);
  assert.equal(
    (await api(games, { headers: second.headers })).sessions.length,
    0,
  );
  const stats = await api("/api/v1/profiles/" + me.id + "?view=personal");
  assert.equal(stats.profile.insights.minigame_summary.sessions_hosted, count);
  console.log("Verified two private histories with", count, "sessions each.");
  assert.deepEqual(ext, []);
} finally {
  await mf.dispose();
}

async function browserChecks({ tasks, user }) {
  const failures = [];
  const selected = tasks[10];
  for (const [engine, width, height, lang] of [
    [chromium, 1320, 970, "en"],
    [webkit, 360, 806, "fr"],
  ]) {
    const desktop = width > 800;
    const browser = await engine.launch();
    try {
      const context = await browser.newContext({
        viewport: { width, height },
        locale: lang === "en" ? "en-US" : "fr-FR",
        hasTouch: !desktop,
        reducedMotion: "reduce",
      });
      const page = await context.newPage();
      page.setDefaultTimeout(20000);
      const bad = [];
      page.on("response", (r) => {
        if (r.status() >= 400)
          bad.push([new URL(r.url()).pathname, r.status()]);
      });
      page.on("pageerror", (e) =>
        bad.push(["pageerror", e.message.slice(0, 140)]),
      );
      page.on("request", (req) => {
        if (/\.glb$|checkout|me\/credits/.test(new URL(req.url()).pathname))
          bad.push(["unexpected", new URL(req.url()).pathname]);
      });
      await context.route("**/*", (r) => {
        const url = new URL(r.request().url());
        if (url.origin !== origin) {
          ext.push(url.hostname);
          return r.abort();
        }
        return r.continue();
      });
      await context.addInitScript(
        ([lang, id]) => {
          localStorage.setItem("i18nextLng", lang);
          sessionStorage.setItem("aiSetupDismissed", id);
          localStorage.setItem(
            "quoti.therapy.theme",
            lang === "fr" ? "night" : "day",
          );
        },
        [lang, user.session.id],
      );
      const visit = async (route, selector) => {
        const response = await page.goto(origin + route);
        assert.equal(response?.status(), 200);
        await page.locator(selector).first().waitFor();
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(160);
        const view = await page.evaluate(() => ({
          title: document.querySelector("h1")?.textContent,
          overflow: document.documentElement.scrollWidth - innerWidth,
          missing: [...document.images].filter(
            (i) => i.complete && !i.naturalWidth,
          ).length,
          bytes: performance
            .getEntriesByType("resource")
            .reduce((n, r) => n + r.encodedBodySize, 0),
        }));
        if (view.overflow > 1 || view.missing || !view.title)
          failures.push([lang, route, view]);
        const axe = await new AxeBuilder({ page }).analyze();
        const issues = axe.violations
          .filter((v) => ["critical", "serious"].includes(v.impact))
          .map((v) => [
            v.id,
            v.nodes.length,
            v.nodes[0]?.target,
            v.nodes[0]?.failureSummary?.slice(0, 230),
          ]);
        if (issues.length) failures.push([lang, route, issues]);
        console.log(
          "View",
          lang,
          route,
          view.title,
          view.overflow,
          view.missing,
          view.bytes,
          issues.length,
        );
      };
      await visit("/", ".studio-task");
      await visit("/paths", "h1");
      await visit("/today", ".daily-feature");
      const idx = user.cookie.indexOf("=");
      await context.addCookies([
        {
          url: origin,
          name: user.cookie.slice(0, idx),
          value: user.cookie.slice(idx + 1),
          httpOnly: true,
          sameSite: "Lax",
        },
      ]);
      if (desktop) {
        await visit("/tasks/" + selected.id, ".exercise-overview");
        const save = page.getByRole("button", {
          name: "Save " + selected.title,
          exact: true,
        });
        await save.click();
        await page
          .getByRole("button", {
            name: "Unsave " + selected.title,
            exact: true,
          })
          .waitFor();
        await page
          .getByRole("button", {
            name: "Add " + selected.title + " to queue",
            exact: true,
          })
          .click();
        await page
          .getByRole("button", {
            name: "Remove " + selected.title + " from queue",
            exact: true,
          })
          .waitFor();
      }
      await visit("/plan", "#saved");
      await page.locator(".xp-trigger").click();
      const panel = page.locator(".xp-panel");
      await panel.locator(".xp-pins button").last().waitFor();
      assert.equal(await panel.locator(".xp-pins button").count(), 12);
      assert.ok(
        await panel
          .locator("[aria-valuenow]")
          .first()
          .getAttribute("aria-valuenow"),
      );
      await panel.locator(".xp-panel-title button").click();
      await panel.waitFor({ state: "hidden" });
      for (const group of ["saved", "queue"]) {
        await page
          .locator("#" + group)
          .getByText(selected.title, { exact: true })
          .first()
          .waitFor();
      }
      await visit("/profile", ".portrait-preview img");
      await checkProfileTabs({ page, context, lang });
      await visit("/help/getting-started", ".qt-help-links a");
      console.log("Verified plan, queue and identity", lang);
      if (bad.length) failures.push([lang, bad]);
    } finally {
      await browser.close();
    }
  }
  assert.deepEqual(failures, []);
}

async function checkProfileTabs({ page, context, lang }) {
  const fr = lang === "fr";
  const save = (tab) =>
    tab.getByRole("button", {
      name: fr ? "Enregistrer le profil" : "Save profile",
      exact: true,
    });
  const share = (tab) =>
    tab.getByRole("button", {
      name: fr ? "Copier le lien" : "Copy link",
      exact: true,
    });
  const visibility = page.getByRole("switch", {
    name: fr
      ? "Basculer la visibilité du profil public"
      : "Toggle public profile visibility",
  });
  const submit = async (tab, status) => {
    const response = tab.waitForResponse(
      (r) =>
        r.url() === origin + "/api/v1/me/profile" &&
        r.request().method() === "PUT",
    );
    await save(tab).click();
    assert.equal((await response).status(), status);
  };
  // Two tabs, one real local session. Only this ephemeral D1 instance sees the profile.
  assert.equal(await visibility.isChecked(), false);
  await visibility.click();
  await submit(page, 200);
  await share(page).waitFor();
  const stale = await context.newPage();
  try {
    await stale.goto(origin + "/profile");
    await share(stale).waitFor();
    const bio = stale.getByRole("textbox", {
      name: fr ? "Bio courte" : "Short bio",
      exact: true,
    });
    await bio.fill("Unsaved text");
    await visibility.click();
    await submit(page, 200);
    await submit(stale, 409);
    await stale
      .getByRole("button", {
        name: fr ? "Recharger le profil" : "Reload profile",
      })
      .waitFor();
    assert.equal(await save(stale).isDisabled(), true);
    assert.equal(await share(stale).count(), 0);
    assert.equal(await bio.inputValue(), "Unsaved text");
    console.log("Verified stale profile rejection in two tabs", lang);
  } finally {
    await stale.close();
  }
}
