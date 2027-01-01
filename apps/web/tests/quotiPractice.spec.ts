import { test, expect, type Page } from "@playwright/test";
import type { PracticePlan } from "@deliberate/shared";
import {
  installAuthenticatedBrowser,
  installAnonymousBrowser,
  fulfillJson,
  expectNoSeriousAccessibilityViolations,
} from "./fixtures";

const criteria = [
  {
    id: "name",
    label: "Name the feeling",
    description: "Reflect the concern.",
  },
  { id: "pause", label: "Leave space", description: "Make room for a reply." },
];
const tasks = [
  "Reflect a feeling",
  "Invite feedback",
  "Name a goal",
  "Écouter",
].map((title, index) => ({
  id: "task-" + index,
  slug: ["alliance-framing", "feedback", "listening", "ecouter"][index],
  title,
  description: "Listen for what matters and offer a short response.",
  skill_domain: "Common factors",
  language: index === 3 ? "fr" : "en",
  base_difficulty: index + 1,
  is_published: true,
  tags: [],
  authors: [],
  created_at: 2,
  updated_at: 2,
  criteria,
}));

function attempt(
  id: string,
  days: number,
  example = "prompt-one",
  task = tasks[0],
) {
  return {
    id,
    session_id: "session-" + id,
    example_id: example,
    task_id: task.id,
    task_title: task.title,
    score_trust: "cloud_trusted",
    completed_at: new Date(Date.now() - days * 86400000).toISOString(),
    overall_score: days ? 2 : 3,
    overall_pass: days === 0,
    example_difficulty: 2,
  };
}

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const link = (page: Page, name: string) =>
  page.getByRole("link", { name, exact: true });
const noOverflow = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(1);

async function catalogue(page: Page) {
  await page.route("**/api/v1/tasks?*", (route) => fulfillJson(route, tasks));
  await page.route("**/api/v1/tasks/languages", (route) =>
    fulfillJson(route, { languages: ["fr", "en"] }),
  );
  await page.route("**/api/v1/tasks/tags", (route) =>
    fulfillJson(route, { tags: [] }),
  );
  await page.route("**/api/v1/tasks/skill-domains", (route) =>
    fulfillJson(route, { skill_domains: ["Common factors"] }),
  );
  for (const task of tasks)
    await page.route("**/api/v1/tasks/" + task.id + "*", (route) =>
      fulfillJson(route, task),
    );
}
async function account(page: Page, overrides: Partial<PracticePlan> = {}) {
  const auth = await installAuthenticatedBrowser(page, { hasOpenAiKey: true });
  await catalogue(page);
  let plan: PracticePlan = {
    revision: 0,
    portrait: null,
    weeklyGoal: null,
    saved: [],
    queue: [],
    ...overrides,
  };
  let conflict = false,
    reads = 0,
    writes = 0;
  await page.route("**/api/v1/me/practice-plan", (route) => {
    const request = route.request();
    expect(request.headers()["x-practice-owner"]).toBe("user-1");
    if (request.method() === "PUT") {
      writes++;
      const update = request.postDataJSON();
      expect(update.revision).toBe(plan.revision);
      if (conflict) {
        conflict = false;
        plan = { ...plan, revision: plan.revision + 1, saved: [tasks[1].id] };
        return fulfillJson(route, { error: "practice_plan_conflict" }, 409);
      }
      plan = { ...update, revision: plan.revision + 1 };
    } else reads++;
    return fulfillJson(route, plan);
  });
  await page.route("**/api/v1/attempts*", (route) =>
    fulfillJson(route, [attempt("a", 4)]),
  );
  return {
    auth,
    current: () => plan,
    reads: () => reads,
    writes: () => writes,
    simulateConflict: () => {
      conflict = true;
    },
  };
}

test("guests can explore the family, day and night themes and bilingual exercises without downloading private data or meshes", async ({
  page,
}) => {
  await installAnonymousBrowser(page);
  await page.route("**/api/v1/admin/whoami", (route) =>
    fulfillJson(route, { isAuthenticated: false, isAdmin: false, email: null }),
  );
  await catalogue(page);
  const requests: string[] = [];
  page.on("request", (request) => {
    if (/\/me\/practice-plan|\/attempts|\.glb(?:\?|$)/.test(request.url()))
      requests.push(request.url());
  });
  await page.setViewportSize({ width: 1350, height: 900 });
  await page.goto("/");
  const menu = button(page, "Menu");
  const siblings = [
    ["QuotiLearn", "https://quotilearn.com/"],
    ["QuotiPsy", "https://www.quotipsy.com/"],
    ["QuotiDoc", "https://www.quotidoc.com/"],
  ] as const;
  async function expectFamily(selector: string) {
    const section = page.locator(selector);
    await expect(section.getByRole("link")).toHaveCount(siblings.length);
    for (const [name, href] of siblings) {
      const sibling = section.getByRole("link", { name: new RegExp(name) });
      await expect(sibling).toBeVisible();
      await expect(sibling).toHaveAttribute("href", href);
      await expect(sibling).toHaveAttribute("target", "_blank");
      await expect(sibling).toHaveAttribute("rel", "noopener noreferrer");
      await expect(sibling).toHaveAttribute("referrerpolicy", "no-referrer");
    }
  }
  await expectFamily(".qt-family-footer");
  await menu.click();
  const drawer = page.getByRole("dialog", { name: "Menu" });
  await expect(drawer).toBeVisible();
  await expect(
    drawer.getByRole("link", { name: "Library", exact: true }),
  ).toBeFocused();
  await expect(drawer.getByRole("link", { name: "3D room" })).toHaveAttribute(
    "href",
    "/rehearsal",
  );
  await expectFamily(".family-inline");
  const learn = page
    .locator(".family-inline")
    .getByRole("link", { name: /QuotiLearn/ });
  await expect(learn).toHaveAttribute("href", "https://quotilearn.com/");
  await learn.focus();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await expect(learn).toBeHidden();
  await page.setViewportSize({ width: 360, height: 780 });
  await expectFamily(".qt-family-footer");
  await button(page, "Menu").click();
  await expectFamily(".family-inline");
  await button(page, "Switch to night mode").click();
  await page.keyboard.press("Escape");
  await page.goto("/today");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
  await expect(link(page, "Practice today’s exercise")).toHaveAttribute(
    "href",
    /\/practice\/task-[012]$/,
  );
  await expect(
    page.getByRole("link", { name: /Sign in to save/ }),
  ).toHaveAttribute("href", /returnTo=%2Ftasks%2Ftask-/);
  await noOverflow(page);
  await expectNoSeriousAccessibilityViolations(page);
  await page.goto("/plan");
  await expect(link(page, "Sign in to build a plan")).toHaveAttribute(
    "href",
    "/login?returnTo=%2Fplan",
  );
  await page.goto("/paths/alliance");
  await expect(link(page, "Start this path")).toHaveAttribute(
    "href",
    "/practice/task-0",
  );
  await page.evaluate(() => localStorage.setItem("i18nextLng", "fr"));
  await page.goto("/today");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Écouter");
  await noOverflow(page);
  expect(requests).toEqual([]);
});

test("compact exercises and illustrated cards share the same plan and remember only the chosen view", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  const plan = await account(page);
  await page.goto("/");
  const results = page.locator("#exercise-results");
  const row = results
    .getByRole("article")
    .filter({ hasText: "Reflect a feeling" });
  await expect(button(page, "List")).toHaveAttribute("aria-pressed", "true");
  await expect(results.getByRole("article")).toHaveCount(4);
  await row
    .getByRole("button", { name: "Show more — Reflect a feeling" })
    .press("Enter");
  await expect(row.getByText(tasks[0].description)).toBeVisible();
  await row.getByRole("button", { name: "Save Reflect a feeling" }).click();
  await expect(
    row.getByRole("button", { name: "Unsave Reflect a feeling" }),
  ).toBeEnabled();
  await noOverflow(page);
  await button(page, "Cards").press("Space");
  await expect(button(page, "Cards")).toBeFocused();
  await expect(results).toHaveAttribute("data-view", "cards");
  await expect(row.getByRole("link", { name: /^View details/ })).toHaveText(
    "View details",
  );
  await row
    .getByRole("button", { name: "Add Reflect a feeling to queue" })
    .click();
  await expect.poll(() => plan.current().queue).toEqual(["task-0"]);
  await noOverflow(page);
  await page.reload();
  await expect(button(page, "Cards")).toHaveAttribute("aria-pressed", "true");
  await expect(
    row.getByRole("button", { name: "Remove Reflect a feeling from queue" }),
  ).toBeEnabled();
  await button(page, "List").press("Enter");
  await expect(row.getByRole("link", { name: /^View details/ })).toContainText(
    "Reflect a feeling",
  );
  await expect(
    row.getByRole("link", { name: /^Start practice/ }),
  ).toHaveAttribute("href", "/practice/task-0");
  await expect(
    row.getByRole("button", { name: "Unsave Reflect a feeling" }),
  ).toBeEnabled();
  expect(plan.writes()).toBe(2);
  await page.reload();
  await expect(button(page, "List")).toHaveAttribute("aria-pressed", "true");
  await noOverflow(page);
});

test("Back to library returns focus to the same exercise and preserves filters in either view", async ({
  page,
}) => {
  await account(page);
  await page.setViewportSize({ width: 360, height: 720 });
  await page.goto("/?language=en");
  for (const view of ["List", "Cards"]) {
    await button(page, view).click();
    const exercise = link(page, "View details — Name a goal");
    await exercise.press("Enter");
    await link(page, "Back to library").press("Enter");
    await expect(page).toHaveURL(/\/\?language=en$/);
    await expect(exercise).toBeFocused();
    await expect(exercise).toBeInViewport();
    await expect(button(page, view)).toHaveAttribute("aria-pressed", "true");
  }
});

test("learning paths skip completed steps and saved, queued and goal changes survive reload", async ({
  page,
}) => {
  const plan = await account(page);
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/paths/alliance");
  await expect(page.getByText("1 of 3 practiced")).toBeVisible();
  await expect(link(page, "Continue this path")).toHaveAttribute(
    "href",
    "/practice/task-1",
  );
  await button(page, "Add path to queue").click();
  await expect(link(page, "In your queue")).toBeVisible();
  expect(plan.current().queue).toEqual(["task-1", "task-2"]);
  await button(page, "Save Reflect a feeling").click();
  await expect(button(page, "Unsave Reflect a feeling")).toBeEnabled();
  await noOverflow(page);
  await link(page, "In your queue").click();
  await expect(page).toHaveURL(/\/plan$/);
  await expect(page.locator("#review").getByText(/Review today/)).toBeVisible();
  await expect(page.locator("#saved h3")).toHaveText("Reflect a feeling");
  await button(page, "Move Name a goal up").click();
  await expect(link(page, "Start next exercise")).toHaveAttribute(
    "href",
    "/practice/task-2",
  );
  await button(page, "Set a goal").click();
  const goal = page.getByRole("spinbutton", {
    name: "Evaluated responses per week",
  });
  await goal.fill("5");
  await button(page, "Save goal").click();
  await expect(
    page.getByRole("progressbar", { name: "Weekly goal" }),
  ).toHaveAttribute("max", "5");
  await page.reload();
  await expect(
    page.getByRole("progressbar", { name: "Weekly goal" }),
  ).toHaveAttribute("max", "5");
  await expect(page.locator("#queue h3")).toHaveText([
    "Name a goal",
    "Invite feedback",
  ]);
  expect(plan.current()).toMatchObject({
    saved: ["task-0"],
    queue: ["task-2", "task-1"],
    weeklyGoal: 5,
    revision: 4,
  });
  await noOverflow(page);
  await expectNoSeriousAccessibilityViolations(page);
  await page
    .locator("#saved")
    .getByRole("button", { name: "Unsave Reflect a feeling" })
    .click();
  await expect(page.locator("#saved h3")).toHaveCount(0);
  await button(page, "Edit goal").click();
  await button(page, "Remove goal").click();
  await expect(button(page, "Set a goal")).toBeVisible();
  expect(plan.current().weeklyGoal).toBeNull();
});

test("an outdated bookmark reloads the server revision and never overwrites a competing edit", async ({
  page,
}) => {
  const plan = await account(page);
  plan.simulateConflict();
  await page.goto("/paths/alliance");
  await button(page, "Save Reflect a feeling").click();
  await expect(page.getByRole("alert")).toContainText("changed in another tab");
  await expect(button(page, "Unsave Invite feedback")).toBeEnabled();
  expect(plan.reads()).toBeGreaterThanOrEqual(2);
  expect(plan.writes()).toBe(1);
  await button(page, "Save Reflect a feeling").click();
  await expect(button(page, "Unsave Reflect a feeling")).toBeEnabled();
  expect(plan.current().saved).toEqual(["task-1", "task-0"]);
});

test("personalized path actions wait for available history while individual exercises stay open", async ({
  page,
}) => {
  const plan = await account(page);
  let release!: () => void;
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  let failed = true;
  await page.route("**/api/v1/attempts*", async (route) => {
    await hold;
    return failed
      ? fulfillJson(route, { error: "unavailable" }, 503)
      : fulfillJson(route, [attempt("previous", 2)]);
  });
  await page.goto("/paths/alliance");
  await expect(button(page, "Save Reflect a feeling")).toBeEnabled();
  await expect(page.getByText("Loading attempts...")).toBeVisible();
  await expect(button(page, "Add path to queue")).toHaveCount(0);
  await expect(link(page, "Start this path")).toHaveCount(0);
  await expect(
    page.locator(".plan-rows a[href='/practice/task-0']"),
  ).toBeVisible();
  release();
  await expect(page.getByText(/Progress couldn’t load/)).toBeVisible();
  await expect(button(page, "Add path to queue")).toHaveCount(0);
  await expect(link(page, "Start this path")).toHaveCount(0);
  failed = false;
  await button(page, "Try again").click();
  await expect(link(page, "Continue this path")).toHaveAttribute(
    "href",
    "/practice/task-1",
  );
  await button(page, "Add path to queue").click();
  await expect.poll(() => plan.current().queue).toEqual(["task-1", "task-2"]);
});

test("an old profile draft cannot re-share results after a privacy change or account switch", async ({
  page,
}) => {
  await account(page);
  const profile = {
    id: "user-1",
    display_name: "Learner",
    email: "learner@example.test",
    bio: "Original",
    is_profile_public: true,
    hasOpenAiKey: true,
  };
  let writes = 0;
  await page.route("**/api/v1/me", (route) => {
    expect(route.request().headers()["x-practice-owner"]).toBe("user-1");
    return fulfillJson(route, profile);
  });
  await page.route("**/api/v1/profiles/user-1?view=personal", (route) =>
    fulfillJson(route, { profile: { ...profile, insights: null } }),
  );
  await page.route("**/api/v1/me/profile", (route) => {
    writes++;
    const request = route.request();
    expect(request.headers()["x-practice-owner"]).toBe("user-1");
    expect(request.postDataJSON()).toEqual({
      expected: {
        displayName: "Learner",
        bio: "Original",
        isPublicProfile: writes === 1,
      },
      displayName: "Learner",
      bio: "Text to keep",
    });
    profile.is_profile_public = false;
    return writes === 1
      ? fulfillJson(route, { error: "profile_conflict" }, 409)
      : fulfillJson(route, { error: "Account changed" }, 403);
  });
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto("/profile");
  const share = button(page, "Copy link");
  const submit = button(page, "Save profile");
  const bio = page.getByRole("textbox", { name: "Short bio" });
  await expect(share).toBeVisible();
  await bio.fill("Text to keep");
  await submit.click();
  await expect(page.getByRole("alert")).toContainText(
    "Your profile changed in another tab.",
  );
  await expect(bio).toHaveValue("Text to keep");
  await expect(bio).not.toBeEditable();
  await expect(share).toHaveCount(0);
  await expect(submit).toBeDisabled();
  await noOverflow(page);
  await expectNoSeriousAccessibilityViolations(page);
  await button(page, "Reload profile").click();
  await expect(bio).toHaveValue("Original");
  await expect(
    page.getByRole("switch", { name: "Toggle public profile visibility" }),
  ).not.toBeChecked();
  await expect(share).toHaveCount(0);
  await bio.fill("Text to keep");
  await submit.click();
  await expect(page.getByRole("alert")).toContainText("Your sign-in changed.");
  await expect(submit).toHaveCount(0);
  await expect(bio).toHaveCount(0);
  await expect(page.locator(".profile-account")).toHaveCount(0);
  await noOverflow(page);
  expect(writes).toBe(2);
});

test("a profile from a different session is never shown or editable", async ({
  page,
}) => {
  await account(page);
  await page.route("**/api/v1/me", (route) =>
    fulfillJson(route, {
      id: "another-user",
      display_name: "Different learner",
      bio: "Other person's biography",
      is_profile_public: true,
    }),
  );
  await page.goto("/profile");
  await expect(page.getByRole("alert")).toContainText("Your sign-in changed.");
  await expect(button(page, "Save profile")).toHaveCount(0);
  await expect(page.getByText("Different learner")).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Short bio" })).toHaveCount(0);
  await expect(button(page, "Copy link")).toHaveCount(0);
});

test("saving the owl avatar preserves unsaved profile and privacy edits across refetches", async ({
  page,
}) => {
  const plan = await account(page);
  let profile = {
    id: "user-1",
    display_name: "Learner",
    email: "learner@example.test",
    bio: "Original",
    is_profile_public: true,
    hasOpenAiKey: true,
  };
  let saves = 0,
    profileReads = 0;
  await page.route("**/api/v1/me", (route) => {
    profileReads++;
    if (profileReads === 2)
      return fulfillJson(route, { error: "Offline" }, 503);
    return fulfillJson(route, {
      ...profile,
      portrait: plan.current().portrait,
    });
  });
  await page.route("**/api/v1/profiles/user-1?view=personal", (route) =>
    fulfillJson(route, {
      profile: {
        ...profile,
        stats: { average_score: null, tasks_played: 0, last_active_at: null },
      },
    }),
  );
  await page.route("**/api/v1/me/profile", (route) => {
    saves++;
    const { displayName, bio, isPublicProfile } = route
      .request()
      .postDataJSON();
    profile = {
      ...profile,
      display_name: displayName,
      bio,
      is_profile_public: isPublicProfile,
    };
    return fulfillJson(route, { ...profile, ok: true });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/profile");
  const name = page.getByLabel("Display name", { exact: true });
  const bio = page.getByRole("textbox", { name: "Short bio", exact: true });
  const privacy = page.getByRole("switch", {
    name: "Toggle public profile visibility",
  });
  const details = page.locator(".profile-account");
  const email = details.getByText("learner@example.test");
  await expect(email).toBeHidden();
  await details.locator("summary").press("Enter");
  await expect(email).toBeVisible();
  await details.locator("summary").press("Space");
  await expect(email).toBeHidden();
  await expect(name).toHaveValue("Learner");
  await name.fill("Sam");
  await bio.fill("Unsaved draft");
  await expect(privacy).toBeChecked();
  await privacy.click();
  const open = button(page, "Choose an avatar");
  await open.click();
  const dialog = page.getByRole("dialog", { name: "Choose an avatar" });
  await expect(dialog.getByRole("radio")).toHaveCount(33);
  await dialog.getByRole("radio", { name: "Fox in a scarf" }).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(
    dialog.getByRole("radio", { name: "Owl with glasses" }),
  ).toBeChecked();
  await expectNoSeriousAccessibilityViolations(page);
  await button(page, "Save avatar").click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("alert")).toContainText(
    "Your edits are still here.",
  );
  await expect(name).toHaveValue("Sam");
  await expect(bio).toHaveValue("Unsaved draft");
  await expect(button(page, "Save profile")).toBeDisabled();
  await expect(button(page, "Copy link")).toHaveCount(0);
  await expect(open).toBeFocused();
  await button(page, "Reload profile").click();
  await expect.poll(() => profileReads).toBeGreaterThan(2);
  await expect(page.locator(".portrait-preview img")).toHaveAttribute(
    "src",
    "/quoti/portraits/0.webp",
  );
  await expect(button(page, "Save profile")).toBeEnabled();
  await expect(name).toHaveValue("Sam");
  await expect(bio).toHaveValue("Unsaved draft");
  await expect(privacy).not.toBeChecked();
  await expect(
    page.getByText("Save your profile to apply this visibility change."),
  ).toBeVisible();
  expect(plan.current().portrait).toBe(0);
  expect(saves).toBe(0);
  await noOverflow(page);
  await button(page, "Save profile").click();
  await expect.poll(() => profile.is_profile_public).toBe(false);
  expect(profile).toMatchObject({ display_name: "Sam", bio: "Unsaved draft" });
  await page.reload();
  await expect(name).toHaveValue("Sam");
  await expect(privacy).not.toBeChecked();
  await expect(page.locator(".portrait-preview img")).toBeVisible();
  await expectNoSeriousAccessibilityViolations(page);
});

test("review compares like prompts, separates incomparable results and retries just the selected prompt without spending", async ({
  page,
}) => {
  await account(page);
  const attempts = [
    attempt("recent", 0),
    attempt("different", 1, "other"),
    attempt("same", 2),
    { ...attempt("local", 3), score_trust: "local_unverified" },
    attempt("unrelated", 4, "other", tasks[1]),
  ];
  const loaded: string[] = [];
  const started: unknown[] = [];
  const paid: string[] = [];
  page.on("request", (request) => {
    if (
      /^\/api\/v1\/(?:me\/credits|practice\/|evaluate)/.test(
        new URL(request.url()).pathname,
      )
    )
      paid.push(request.url());
  });
  await page.route("**/api/v1/attempts*", (route) =>
    fulfillJson(route, attempts),
  );
  await page.route("**/api/v1/me/attempts/*/feedback", (route) => {
    const id = route.request().url().split("/").at(-2)!;
    loaded.push(id);
    const entry = attempts.find((row) => row.id === id)!;
    return fulfillJson(route, {
      id,
      taskId: entry.task_id,
      exampleId: entry.example_id,
      criteria: criteria.map((item, i) => ({
        ...item,
        rationale: i ? "Pause for a response." : "Reflect a feeling.",
        score: (id === "recent" ? 4 : 3) - i,
      })),
    });
  });
  const item = {
    session_item_id: "new-item",
    example_id: "prompt-one",
    task_id: "task-0",
    patient_text: "I wish I knew what to do.",
    target_difficulty: 2,
  };
  const current = {
    id: "retry",
    source_task_id: item.task_id,
    created_at: 3,
    mode: "single_task",
    item_count: 1,
    completed_count: 0,
    first_unfinished_item_id: "new-item",
    items: [item],
  };
  await page.route("**/api/v1/sessions/start", (route) => {
    started.push(route.request().postDataJSON());
    return fulfillJson(route, { session_id: "retry", items: [item] });
  });
  let hasNewSession = false;
  await page.route("**/api/v1/sessions?*", (route) =>
    fulfillJson(
      route,
      hasNewSession
        ? [current]
        : [
            {
              ...current,
              id: "wrong",
              items: [{ ...item, patient_text: "Do not show this prompt." }],
            },
          ],
    ),
  );
  await page.route("**/api/v1/sessions/retry/attempts", (route) =>
    fulfillJson(route, []),
  );
  await page.setViewportSize({ width: 360, height: 844 });
  await page.goto("/history");
  const review = page.getByRole("button", { name: /^Review 1\./ });
  await expect(review).toBeVisible();
  const totals = page.locator(".history-counts strong");
  const exerciseFilter = page.locator(".history-filter select");
  await expect(totals).toHaveText(["5", "2", "1"]);
  await exerciseFilter.selectOption("task-1");
  await expect(totals).toHaveText(["1", "1", "0"]);
  await exerciseFilter.selectOption("");
  await expect(totals).toHaveText(["5", "2", "1"]);
  expect(loaded).toHaveLength(0);
  await review.click();
  const other = page.getByLabel("Compare this attempt with");
  await expect(other).toHaveValue("same");
  await expect(other.getByRole("option")).toHaveCount(4);
  await expect(page.getByText("Change +1.0")).toHaveCount(2);
  expect(loaded.sort()).toEqual(["recent", "same"]);
  const focus = page.getByLabel("Focus for the retry");
  await expect(focus).toHaveValue("pause");
  await other.selectOption("local");
  await expect(page.getByText(/scoring mode differs/)).toBeVisible();
  await expect(page.locator(".criterion-delta")).toHaveCount(0);
  await other.selectOption("different");
  await expect(page.getByText(/scoring mode differs/)).toBeVisible();
  await expect(page.locator(".criterion-delta")).toHaveCount(0);
  await noOverflow(page);
  await expectNoSeriousAccessibilityViolations(page);
  await focus.selectOption("name");
  await button(page, "Retry this prompt").click();
  await expect(page).toHaveURL(/\/practice\/task-0\?session=retry$/);
  await expect(
    page.getByText("That practice session isn’t available."),
  ).toBeVisible();
  await expect(page.getByText("Do not show this prompt.")).toHaveCount(0);
  expect(started).toHaveLength(1);
  hasNewSession = true;
  await button(page, "Try again").click();
  await expect(page.locator(".practice-target strong")).toHaveText(
    "Name the feeling",
  );
  await expect(page.getByText(item.patient_text).first()).toBeVisible();
  expect(started).toEqual([
    {
      mode: "single_task",
      task_id: "task-0",
      item_count: 1,
      retry_attempt_id: "recent",
    },
  ]);
  expect(paid).toHaveLength(0);
  await noOverflow(page);
});

test("a removed prompt cannot open a paid session or leak prior feedback", async ({
  page,
}) => {
  await account(page);
  await page.route("**/api/v1/me/attempts/*/feedback", (route) =>
    fulfillJson(route, { error: "unavailable" }, 404),
  );
  await page.goto("/history");
  await page.getByRole("button", { name: /^Review 1\./ }).click();
  await expect(
    page.getByText(/couldn’t retrieve this evaluation/),
  ).toBeVisible();
  await expect(button(page, "Retry this prompt")).toHaveCount(0);
});

test.describe("touch navigation", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 700 } });
  test("tapping a wrapped saved exercise opens the intended task without removing it", async ({
    page,
  }) => {
    const plan = await account(page, { saved: ["task-0"] });
    const title =
      "Reflect a feeling when a client doubts their ability to make a change";
    const longTask = { ...tasks[0], title };
    await page.route("**/api/v1/tasks?*", (route) =>
      fulfillJson(route, [longTask]),
    );
    await page.route("**/api/v1/tasks/task-0*", (route) =>
      fulfillJson(route, longTask),
    );
    await page.goto("/plan");
    await page
      .locator("#saved")
      .getByRole("link", { name: title, exact: true })
      .tap();
    await expect(page).toHaveURL(/\/tasks\/task-0(?:\?|$)/);
    await expect(
      page.getByRole("heading", { level: 1, name: title }),
    ).toBeVisible();
    expect(plan.writes()).toBe(0);
    expect(plan.current().saved).toEqual(["task-0"]);
  });
});

test("bookmarks and paths include published exercises past the first catalogue page", async ({
  page,
}) => {
  const rows = Array.from({ length: 53 }, (_, i) => ({
    ...tasks[0],
    id: "extended-" + i,
    title: "Exercise " + i,
  }));
  await account(page, { saved: ["extended-52"] });
  const requests: number[] = [];
  await page.route("**/api/v1/tasks?*", (route) => {
    const params = new URL(route.request().url()).searchParams;
    const offset = Number(params.get("offset") ?? 0),
      limit = Number(params.get("limit") ?? 50);
    expect(params.has("allPages")).toBe(false);
    requests.push(offset);
    return fulfillJson(route, rows.slice(offset, offset + limit));
  });
  await page.goto("/plan#saved");
  await expect(page.locator("#saved h3")).toHaveText("Exercise 52");
  await expect(page.locator("#saved")).toBeInViewport();
  expect(requests).toEqual([0, 50]);
});

test("a keyboard user can explore a long exercise and reach history through the account menu", async ({
  page,
}) => {
  await account(page);
  const description =
    "Listen for a feeling before naming the goal and check that your words fit the moment. " +
    "Ask one open question. ".repeat(10) +
    "Leave space for a reply.";
  await page.route("**/api/v1/tasks?*", (route) =>
    fulfillJson(route, [
      { ...tasks[0], description, tags: ["feeling", "goals", "collaboration"] },
    ]),
  );
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  const card = page.locator("article.studio-task");
  const more = card.getByRole("button", {
    name: "Show more — Reflect a feeling",
  });
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await expect(card.getByText(/Leave space for a reply/)).toHaveCount(0);
  await more.press("Enter");
  await expect(card.getByText(description)).toBeVisible();
  await expect(card.getByText("collaboration")).toBeVisible();
  await card.getByRole("button", { name: /Show less/ }).press("Space");
  await expect(more).toBeFocused();
  const profile = button(page, "Profile");
  await profile.press("ArrowDown");
  const item = (name: string) => page.getByRole("menuitem", { name });
  await expect(item("Profile")).toBeFocused();
  await page.keyboard.press("End");
  await expect(item("Log out")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(profile).toBeFocused();
  await profile.press("Enter");
  await expect(item("Profile")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(item("History")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/history$/);
});

async function completedExercise(page: Page, taskId: string) {
  const cue = {
    task_id: taskId,
    example_id: "old",
    session_item_id: "old-item",
    patient_text: "An old prompt.",
    target_difficulty: 1,
  };
  const next = {
    ...cue,
    session_item_id: "fresh",
    example_id: "fresh",
    patient_text: "A fresh prompt.",
  };
  const session = {
    id: "done",
    created_at: 1,
    source_task_id: cue.task_id,
    mode: "single_task",
    item_count: 1,
    completed_count: 1,
    first_unfinished_item_id: null,
    items: [cue],
  };
  let starts = 0;
  await page.route("**/api/v1/sessions?*", (route) =>
    fulfillJson(
      route,
      starts
        ? [
            {
              ...session,
              id: "new",
              created_at: 3,
              completed_count: 0,
              items: [next],
            },
            session,
          ]
        : [session],
    ),
  );
  await page.route("**/api/v1/sessions/start", (route) => {
    starts++;
    return fulfillJson(route, { session_id: "new", items: [next] });
  });
  await page.route("**/api/v1/sessions/*/attempts", (route) =>
    fulfillJson(route, []),
  );
  return () => starts;
}

test("a guest signing in from today's exercise starts a fresh round and can get back to Today", async ({
  page,
}) => {
  const { auth } = await account(page);
  auth.setAuthenticated(false);
  await page.route("**/api/auth/sign-in/email", (route) => {
    auth.setAuthenticated(true);
    return fulfillJson(route, {
      user: auth.getSession()!.user,
      token: "synthetic",
    });
  });
  await page.goto("/today");
  const start = link(page, "Practice today’s exercise");
  const taskId = (await start.getAttribute("href"))!.split("/").at(-1)!;
  const starts = await completedExercise(page, taskId);
  await start.click();
  await expect(page).toHaveURL(/\/login\?returnTo=/);
  expect(new URL(page.url()).searchParams.get("returnTo")).toBe(
    "/practice/" + taskId + "?from=today",
  );
  await page.getByLabel("Email", { exact: true }).fill("learner@example.com");
  await page
    .getByLabel("Password", { exact: true })
    .fill("synthetic passphrase");
  await button(page, "Sign in").click();
  await expect(page.getByText("A fresh prompt.").first()).toBeVisible();
  expect(starts()).toBe(1);
  await page.locator(".practice-page a[href='/today']").click();
  await expect(page).toHaveURL(/\/today$/);
});
test("starting from the plan opens one fresh session if the most recent one is finished", async ({
  page,
}) => {
  await account(page, { queue: ["task-0"] });
  const starts = await completedExercise(page, "task-0");
  await page.goto("/plan#queue");
  await link(page, "Start next exercise").click();
  await expect(page.getByText("A fresh prompt.").first()).toBeVisible();
  expect(starts()).toBe(1);
  await page.locator(".practice-page a[href='/plan#queue']").click();
  await expect(page.locator("#queue")).toBeInViewport();
  await link(page, "Start next exercise").click();
  await expect(page.getByText("A fresh prompt.").first()).toBeVisible();
  expect(starts()).toBe(1);
});

const insights = {
  score_trend: [2, 2.5, 3, 1.75, 2.75, 3, 3.1, 2.9, 3.4, 3.25, 3.65, 3.7].map(
    (average_score, i) => ({
      period_start: Date.UTC(2026, 8, 28 + (i + (i >= 4 ? 2 : 0)) * 7),
      period_end: Date.UTC(2026, 8, 28 + (i + (i >= 4 ? 2 : 0) + 1) * 7),
      average_score,
      attempts: i + 1,
    }),
  ),
  skill_domain_breakdown: [
    "Common factors",
    "Systemic therapy",
    "Schema therapy and empathic confrontation",
    "Acceptance and commitment therapy",
  ].map((label, i) => ({
    label,
    attempts: [30, 26, 17, 5][i],
    average_score: 3.68 - i / 3,
  })),
  tag_breakdown: [
    "Alliance",
    "Feedback",
    "Reflection",
    "Containment",
    "Escalation",
  ].map((label, i) => ({
    label,
    attempts: 6 + i,
    average_score: 2.1 + i * 0.3,
  })),
  difficulty_mix: [6, 15, 31, 16, 10].map((attempts, i) => ({
    difficulty: i + 1,
    attempts,
    average_score: 3.4 - i * 0.2,
  })),
  practice_summary: {
    total_attempts: 78,
    total_minutes: 162,
    sessions: 20,
    average_session_minutes: 8.1,
    average_attempt_score: 3.12,
    current_streak_days: 1,
    best_streak_days: 6,
  },
  minigame_summary: {
    sessions_hosted: 1,
    rounds_logged: 2,
    completed_rounds: 2,
    players_hosted: 3,
    average_rounds_per_session: 2,
    recent_sessions: [
      {
        session_id: "game-1",
        started_at: Date.UTC(2026, 10, 4),
        ended_at: Date.UTC(2026, 10, 4) + 360000,
        duration_minutes: 6,
        rounds: 2,
        players: 3,
      },
    ],
  },
};
test("personal progress recovers in place and weekly details work with keyboard and pointer on narrow screens", async ({
  page,
}) => {
  await account(page);
  await page.setViewportSize({ width: 360, height: 760 });
  let requests = 0;
  await page.route("**/api/v1/profiles/user-1?view=personal", (route) =>
    ++requests === 1
      ? fulfillJson(route, { error: "temporarily_unavailable" }, 503)
      : fulfillJson(route, { profile: { id: "user-1", insights } }),
  );
  await page.goto("/profile");
  const panel = page.locator(".profile-insights");
  await link(page, "My progress").press("Enter");
  await expect(panel).toBeFocused();
  await expect(panel).toBeInViewport();
  await expect(panel.getByRole("alert")).toContainText(
    "Progress couldn’t load",
  );
  await panel.getByRole("button", { name: "Try again" }).click();
  const weeks = page
    .getByRole("radiogroup", { name: "Choose a practice week" })
    .getByRole("radio");
  await expect(weeks).toHaveCount(12);
  await expect(weeks.last()).toBeChecked();
  await expect(panel.locator("line[stroke-dasharray]")).toHaveCount(1);
  const earlier = button(page, "Previous practice week");
  const later = button(page, "Next practice week");
  await expect(later).toBeDisabled();
  await earlier.click();
  await expect(weeks.nth(10)).toBeChecked();
  await later.click();
  await expect(weeks.last()).toBeChecked();
  await weeks.last().press("ArrowLeft");
  await expect(weeks.nth(10)).toBeChecked();
  await expect(panel.locator(".trend-caption")).toContainText("3.65 / 4");
  await weeks.first().click();
  await expect(weeks.first()).toBeChecked();
  await expect(earlier).toBeDisabled();
  await expect(weeks.first()).toHaveAccessibleName(
    /Sep 28, 2026, 2.0 \/ 4, 1 attempt$/,
  );
  await expect(panel.locator(".difficulty-list li")).toHaveCount(5);
  await expect(panel.locator(".recent-games")).toBeVisible();
  await noOverflow(page);
  await expectNoSeriousAccessibilityViolations(page);
  expect(requests).toBe(2);
});
test("public French progress wraps long labels and never includes a learner's hosted games", async ({
  page,
}) => {
  await account(page);
  await page.setViewportSize({ width: 320, height: 728 });
  await page.addInitScript(() => localStorage.setItem("i18nextLng", "fr"));
  const label = "Communication".repeat(5);
  await page.route("**/api/v1/profiles/public", (route) =>
    fulfillJson(route, {
      profile: {
        id: "public",
        display_name: "Mara Dupont",
        portrait: 0,
        bio: "Écoute.",
        created_at: "2026-10-15T00:00:00.000Z",
        stats: {
          average_score: 3.12,
          tasks_played: 8,
          last_active_at: "2026-11-02T17:20:00.000Z",
        },
        insights: {
          ...insights,
          skill_domain_breakdown: [{ label, attempts: 3, average_score: 3.18 }],
        },
      },
    }),
  );
  await page.goto("/profiles/public");
  const panel = page.locator(".profile-insights");
  await expect(panel.locator(".progress-summary")).toContainText("3,12 / 4");
  await expect(panel.getByText(label)).toBeVisible();
  await expect(panel.locator(".recent-games")).toHaveCount(0);
  await expect(panel.getByRole("radio").last()).toBeChecked();
  await noOverflow(page);
  await expectNoSeriousAccessibilityViolations(page);
});

test("Help gives guests a free rehearsal and shows credit activity only for an eligible account", async ({
  page,
}) => {
  const { auth } = await account(page);
  auth.setAuthenticated(false);
  let creditCalls = 0;
  page.on("request", (req) => {
    if (/^\/api\/v1\/(me|practice)\/credits/.test(new URL(req.url()).pathname))
      creditCalls++;
  });
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/help");
  await expect(
    page.locator(".qt-help-content a[href='/rehearsal']"),
  ).toBeVisible();
  await expect(page.locator(".qt-help-links a[href='/credits']")).toHaveCount(
    0,
  );
  await expect(
    page.locator(".qt-help-links a[href='/settings']"),
  ).toBeVisible();
  await noOverflow(page);
  await expectNoSeriousAccessibilityViolations(page);
  await button(page, "Open help navigation").click();
  await page
    .getByRole("searchbox", { name: "Find answers" })
    .fill("spaced review");
  await expect(
    page
      .getByRole("navigation", { name: "Help sections" })
      .getByRole("link", { name: /Getting started/ }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  expect(creditCalls).toBe(0);
  auth.setAuthenticated(true);
  await page.route("**/api/v1/me/settings", (r) =>
    fulfillJson(r, {
      aiMode: "studio_credits",
      studioCreditsAvailable: true,
      hasOpenAiKey: false,
      storeAudio: false,
    }),
  );
  await page.route("**/api/v1/me/credits*", (r) =>
    fulfillJson(r, { balanceMicros: 0, availableMicros: 0 }),
  );
  await page.addInitScript(() => localStorage.setItem("i18nextLng", "fr"));
  await page.goto("/help");
  await expect(page.locator(".qt-help-links a[href='/credits']")).toBeVisible();
  await expect(page.locator(".qt-help-links a[href='/settings']")).toHaveCount(
    0,
  );
  await noOverflow(page);
  await expectNoSeriousAccessibilityViolations(page);
});

test("guest XP survives a reload, previews the next look and stays out of the account API", async ({
  page,
}) => {
  await installAnonymousBrowser(page);
  await page.route("**/api/v1/admin/whoami", (route) =>
    fulfillJson(route, { isAuthenticated: false, isAdmin: false, email: null }),
  );
  await catalogue(page);
  const requests: string[] = [];
  page.on("request", (req) => {
    if (req.url().includes("/me/progress")) requests.push(req.url());
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/tasks/task-0");
  const bar = page.locator(".xp-trigger");
  await expect(bar).toHaveAccessibleName(/Level 1, 5 XP total/);
  await bar.press("Enter");
  const dialog = page.getByRole("dialog", { name: "My progress" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("progressbar")).toHaveAttribute(
    "aria-valuenow",
    "5",
  );
  await expect(dialog.locator(".xp-pins button")).toHaveCount(12);
  await expect(dialog.locator('[data-unlocked="true"]')).toHaveCount(1);
  await expectNoSeriousAccessibilityViolations(page);
  await dialog.getByRole("button", { name: /next look unlocks/ }).click();
  await expect(
    dialog.getByRole("heading", { name: "The coral scarf" }),
  ).toBeVisible();
  await expect(dialog.locator(".xp-looks button")).toHaveCount(6);
  await dialog.locator(".xp-looks button").last().click();
  await expect(
    dialog.getByRole("heading", { name: "Golden leaves" }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: /next look unlocks/ }).click();
  await expect(
    dialog.getByRole("heading", { name: "The coral scarf" }),
  ).toBeVisible();
  await button(page, "Earn XP").click();
  await expect(dialog.getByText("Complete a response")).toBeVisible();
  await noOverflow(page);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(bar).toBeFocused();
  await link(page, "Back to library").click();
  await page.reload();
  await expect(bar).toHaveAccessibleName(/5 XP total/);
  expect(requests).toEqual([]);
});

test("member XP retries the exact lost marker, keeps private progress separate and survives re-entry", async ({
  page,
}) => {
  const { auth } = await account(page);
  const markers: unknown[] = [];
  await page.route("**/api/v1/me/progress", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const marker = route.request().postDataJSON();
    markers.push(marker);
    if (markers.length === 1) return fulfillJson(route, {}, 503);
    return route.fallback();
  });
  await page.goto("/tasks/task-0");
  const bar = page.locator(".xp-trigger");
  await expect(bar).toHaveAccessibleName(/couldn’t sync/);
  await bar.click();
  const dialog = page.getByRole("dialog", { name: "My progress" });
  await dialog.getByRole("button", { name: "Try again" }).click();
  await expect(dialog.locator(".xp-level")).toContainText("5 XP earned");
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  expect(markers).toEqual([
    { activity: "exercise", day: expect.any(Number), slot: 1 },
    markers[0],
  ]);
  await button(page, "Close progress").click();
  await link(page, "Back to library").click();
  const first = auth.getSession()!;
  auth.setSession({
    ...first,
    user: { ...first.user, id: "user-2" },
    session: { ...first.session, id: "session-2", userId: "user-2" },
  });
  await page.reload();
  await expect(bar).toHaveAccessibleName(/Level 1, 0 XP total/);
  auth.setSession(first);
  await page.reload();
  await expect(bar).toHaveAccessibleName(/Level 1, 5 XP total/);
  expect(
    await page.evaluate(() =>
      localStorage.getItem("quoti.therapy.guest-xp.v1"),
    ),
  ).toBeNull();
});
