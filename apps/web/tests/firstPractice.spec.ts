import { test, expect, type Page, type Request } from "@playwright/test";
import path from "node:path";
import {
  installAnonymousBrowser,
  installAuthenticatedBrowser,
  fulfillJson,
  createManagedSession,
  expectNoSeriousAccessibilityViolations,
} from "./fixtures";

const task = {
  id: "reflect",
  title: "Reflecting a feeling",
  slug: "reflection",
  description: "Name a feeling and leave room for a reply.",
  skill_domain: "Communication",
  language: "en",
  base_difficulty: 2,
  is_published: true,
  tags: [],
  authors: [],
  created_at: 2,
  updated_at: 2,
  criteria: [
    {
      id: "one",
      label: "Name the feeling",
      description: "Acknowledge the concern in your own words.",
    },
  ],
};
const alternative = {
  ...task,
  id: "fr",
  language: "fr",
  title: "Refléter une émotion",
  base_difficulty: 1,
};
const items = [
  "I have so much on my mind.",
  "I can't find the right words.",
  "Sometimes it helps to talk.",
].map((patient_text, i) => ({
  patient_text,
  session_item_id: "turn-" + i,
  example_id: "ex-" + i,
  task_id: task.id,
  target_difficulty: 2,
}));
const current = {
  id: "practice-1",
  created_at: 2,
  source_task_id: task.id,
  mode: "single_task",
  item_count: 3,
  completed_count: 2,
  first_unfinished_item_id: items[1].session_item_id,
  items,
};
const practice = "/practice/reflect";

async function shot(page: Page, name: string) {
  if (process.env.STUDIO_CAPTURE_DIR)
    await page.screenshot({
      path: path.join(process.env.STUDIO_CAPTURE_DIR, name + ".png"),
    });
}
async function routes(page: Page, first = false) {
  let started = 0;
  await page.route("**/api/auth/config", (r) =>
    fulfillJson(r, {
      ready: true,
      emailPassword: true,
      emailDelivery: true,
      providers: { github: false, google: false, apple: false },
    }),
  );
  await page.route("**/api/v1/admin/whoami", (r) =>
    fulfillJson(r, { isAuthenticated: false, isAdmin: false, email: null }),
  );
  await page.route("**/api/v1/me", (r) =>
    fulfillJson(r, {
      id: "user-1",
      display_name: "Learner",
      hasOpenAiKey: true,
    }),
  );
  let settings = {
    aiMode: first ? "local_prefer" : "openai_only",
    hasOpenAiKey: true,
    hasServerOpenAiKey: true,
    hasPersonalOpenAiKey: false,
    localAiBaseUrl: "http://127.0.0.1:8484",
    storeAudio: false,
  };
  await page.route("**/api/v1/me/settings", (r) => {
    if (r.request().method() === "PUT")
      settings = { ...settings, ...r.request().postDataJSON() };
    return fulfillJson(r, settings);
  });
  await page.route("**/api/v1/tasks?*", (r) =>
    fulfillJson(r, [
      alternative,
      task,
      {
        ...task,
        id: "hard",
        title: "A more difficult exercise",
        base_difficulty: 5,
      },
    ]),
  );
  await page.route("**/api/v1/tasks/languages", (r) =>
    fulfillJson(r, { languages: ["fr", "en"] }),
  );
  await page.route("**/api/v1/tasks/tags", (r) => fulfillJson(r, { tags: [] }));
  await page.route("**/api/v1/tasks/skill-domains", (r) =>
    fulfillJson(r, { skill_domains: [] }),
  );
  await page.route("**/api/v1/tasks/reflect*", (r) => fulfillJson(r, task));
  await page.route("**/api/v1/sessions?*", (r) =>
    fulfillJson(
      r,
      first && !started
        ? []
        : [
            first
              ? {
                  ...current,
                  completed_count: 0,
                  first_unfinished_item_id: items[0].session_item_id,
                }
              : current,
          ],
    ),
  );
  await page.route("**/api/v1/sessions/start", (r) => {
    started++;
    return fulfillJson(r, { session_id: current.id, items });
  });
  await page.route("**/api/v1/sessions/practice-1/attempts", (r) =>
    fulfillJson(r, []),
  );
  return () => started;
}
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const link = (p: Page, name: string) =>
  p.getByRole("link", { name, exact: true });
const fit = async (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    )
    .toBeLessThanOrEqual(1);
async function credentials(page: Page) {
  await page.getByLabel("Email", { exact: true }).fill("learner@example.test");
  await page
    .getByLabel("Password", { exact: true })
    .fill("a synthetic practice passphrase");
}

test("a learner chooses, registers and follows an email in another browser through setup to a first draft", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(55000);
  await installAnonymousBrowser(page);
  await routes(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  let signup = "",
    resend = "";
  await page.route("**/api/auth/sign-up/email", (r) => {
    signup = r.request().postDataJSON().callbackURL;
    return fulfillJson(r, {
      token: null,
      user: { ...createManagedSession().user, emailVerified: false },
    });
  });
  await page.route("**/api/auth/send-verification-email", (r) => {
    resend = r.request().postDataJSON().callbackURL;
    return fulfillJson(r, { status: true });
  });
  await page.goto("/");
  await expect(
    page.getByRole("region", { name: "A good place to start" }),
  ).toContainText(task.title);
  await expect(page.locator(".studio-task")).toHaveCount(3);
  await expect(link(page, "Try this exercise")).toHaveAttribute(
    "href",
    practice,
  );
  await shot(page, "01-library");
  await link(page, "Try this exercise").click();
  await expect(page.locator(".exercise-destination")).toContainText(task.title);
  await expect(page.locator(".exercise-destination a")).toHaveAttribute(
    "href",
    "/tasks/reflect",
  );
  await shot(page, "02-login");
  await page.goto(practice + "?session=private-session&draft=unsent");
  await link(page, "Create an account").click();
  await expect(page.locator(".exercise-destination")).toContainText(task.title);
  await expect(
    page.getByRole("listitem").filter({ hasText: "Account" }),
  ).toHaveAttribute("aria-current", "step");
  await shot(page, "03-signup");
  await expectNoSeriousAccessibilityViolations(page);
  await credentials(page);
  await page
    .getByLabel("Confirm password", { exact: true })
    .fill("a synthetic practice passphrase");
  await button(page, "Create an account").click();
  await expect(
    page.getByRole("heading", { name: "Check your inbox" }),
  ).toBeVisible();
  await expect(page.locator(".exercise-destination")).toContainText(task.title);
  await expect(link(page, "Back to sign in")).toHaveAttribute(
    "href",
    /private-session/,
  );
  await shot(page, "04-confirm");
  await button(page, "Resend confirmation email").click();
  await expect.poll(() => resend).toBe(signup);
  const dest = new URL(resend);
  expect(dest.origin).toBe(new URL(baseURL!).origin);
  expect(dest.pathname).toBe("/login");
  expect([...dest.searchParams.entries()]).toEqual([
    ["returnTo", practice],
    ["verified", "1"],
  ]);
  expect(dest.hash).toBe("");
  const fresh = await browser.newPage({
    baseURL,
    viewport: { width: 360, height: 820 },
  });
  try {
    const auth = await installAnonymousBrowser(fresh);
    const started = await routes(fresh, true);
    await fresh.route("**/api/auth/sign-in/email", (r) => {
      auth.setSession(createManagedSession());
      return fulfillJson(r, {
        token: "synthetic",
        user: createManagedSession().user,
      });
    });
    await fresh.goto(resend);
    await expect(fresh.locator(".exercise-destination")).toContainText(
      task.title,
    );
    await expect(button(fresh, "Sign in")).toBeVisible();
    expect(started()).toBe(0);
    await fit(fresh);
    await shot(fresh, "05-verified");
    await credentials(fresh);
    await button(fresh, "Sign in").click();
    const dialog = fresh.getByRole("dialog");
    await expect(dialog.locator(".exercise-destination")).toContainText(
      task.title,
    );
    await expect(dialog.getByRole("heading")).toBeFocused();
    await fit(fresh);
    await shot(fresh, "06-connection");
    await button(fresh, "Browse for now").click();
    await expect(fresh.getByText(items[0].patient_text)).toBeVisible();
    await button(fresh, "Choose a connection").click();
    await button(fresh, "Studio connection").click();
    await expect(dialog).toHaveCount(0);
    await expect(fresh).toHaveURL(/\/practice\/reflect$/);
    await expect(button(fresh, "Choose a connection")).toHaveCount(0);
    await fresh.evaluate(() => scrollTo(0, 0));
    await fit(fresh);
    await expect(fresh.getByText(items[0].patient_text)).toBeInViewport({
      ratio: 1,
    });
    await expect(button(fresh, "Start recording")).toBeInViewport({ ratio: 1 });
    await shot(fresh, "07-practice");
    const guide = fresh.getByText("The practice cycle", { exact: true });
    await guide.press("Enter");
    await expect(fresh.locator(".practice-guide .studio-phases")).toBeVisible();
    await guide.press("Enter");
    const expectJump = async (id: string) => {
      const target = fresh.locator(id);
      await expect(target).toBeFocused();
      const top = await target.evaluate(
        (node) =>
          node.getBoundingClientRect().top -
          document.querySelector(".studio-header")!.getBoundingClientRect()
            .bottom,
      );
      expect(top).toBeGreaterThanOrEqual(8);
      await expect(target).toBeInViewport();
    };
    await button(fresh, "Reply").click();
    await expectJump("#practice-response");
    await button(fresh, "Prompt").focus();
    await fresh.keyboard.press("Enter");
    await expectJump("#current-prompt");
    await expect(fresh.getByText(items[0].patient_text)).toBeInViewport();
    await button(fresh, "See criteria").click();
    await expectJump("#practice-criteria");
    await button(fresh, "Back to prompt").click();
    await expectJump("#current-prompt");
    await fresh.getByRole("radio", { name: /^Type/ }).check();
    const draft = fresh.getByLabel("Written response", { exact: true });
    await draft.fill("It sounds like you have been carrying a lot.");
    await fresh.setViewportSize({ width: 1280, height: 900 });
    await expect(draft).toHaveValue(
      "It sounds like you have been carrying a lot.",
    );
    await expect(button(fresh, "Evaluate written response")).toBeEnabled();
    await fit(fresh);
    await shot(fresh, "08-response");
    expect(started()).toBe(1);
  } finally {
    await fresh.close();
  }
});

test("resume uses the first incomplete prompt on a new device and honours a saved zero", async ({
  page,
}) => {
  await installAuthenticatedBrowser(page, { hasOpenAiKey: true });
  const started = await routes(page);
  await page.route("**/api/v1/me/practice-resume", (r) =>
    fulfillJson(r, {
      task_id: task.id,
      title: task.title,
      session_id: current.id,
    }),
  );
  await page.goto("/");
  await link(page, "Resume practice").click();
  await expect(page).toHaveURL(/\/practice\/reflect\?session=practice-1$/);
  await expect(page.getByText(items[1].patient_text)).toBeVisible();
  await page.locator("#current-prompt button").first().click();
  await expect(page.getByText(items[0].patient_text)).toBeVisible();
  await page.reload();
  await expect(page.getByText(items[0].patient_text)).toBeVisible();
  expect(started()).toBe(0);
});

async function switchLearner(
  page: Page,
  auth: Awaited<ReturnType<typeof installAuthenticatedBrowser>>,
) {
  const next = createManagedSession();
  next.user.id = "other";
  next.session.userId = "other";
  next.session.id = "other-session";
  auth.setSession(next);
  await page.evaluate(() =>
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: "better-auth.message",
        newValue: JSON.stringify({
          event: "session",
          data: { trigger: "sign-in" },
        }),
      }),
    ),
  );
}

test("switching learners during session creation isolates the next prompt and draft", async ({
  page,
}) => {
  const auth = await installAuthenticatedBrowser(page, { hasOpenAiKey: true });
  await routes(page);
  await page.route("**/api/v1/sessions?*", (r) => fulfillJson(r, []));
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  let calls = 0;
  let first!: Request;
  const oldPrompt = "Private prompt for the previous learner.";
  await page.route("**/api/v1/sessions/start", async (r) => {
    if (++calls !== 1) return fulfillJson(r, { session_id: current.id, items });
    first = r.request();
    await pending;
    await fulfillJson(r, {
      session_id: "older",
      items: [
        { ...items[0], session_item_id: "old-turn", patient_text: oldPrompt },
      ],
    });
  });
  try {
    await page.goto(practice);
    await expect.poll(() => calls).toBe(1);
    await switchLearner(page, auth);
    await expect.poll(() => calls).toBe(2);
    await expect(page.getByText(items[0].patient_text)).toBeVisible();
    await page.getByRole("radio", { name: /^Type/ }).check();
    const draft = page.getByLabel("Written response", { exact: true });
    await draft.fill("The new learner’s reply.");
    release();
    const result = await first.response();
    if (result) expect(await result.finished()).toBeNull();
    else expect(first.failure()?.errorText).toContain("ABORTED");
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    await expect(page.getByText(oldPrompt)).toHaveCount(0);
    await expect(page.getByText(items[0].patient_text)).toBeVisible();
    await expect(draft).toHaveValue("The new learner’s reply.");
    expect(calls).toBe(2);
  } finally {
    release();
  }
});

test("going back to a saved session cancels a pending new session without losing the draft", async ({
  page,
}) => {
  await installAuthenticatedBrowser(page, { hasOpenAiKey: true });
  await routes(page);
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  let first!: Request;
  await page.route("**/api/v1/sessions/start", async (r) => {
    first = r.request();
    await pending;
    await fulfillJson(r, { session_id: "too-late", items });
  });
  const linkToSaved = practice + "?session=" + current.id;
  await page.goto(linkToSaved);
  await expect(page.getByText(items[1].patient_text)).toBeVisible();
  // Two history entries for the same task, one with an explicit saved session.
  await page.evaluate((path) => {
    window.history.pushState(null, "", path);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, practice);
  await page.getByRole("radio", { name: /^Type/ }).check();
  const draft = page.getByLabel("Written response", { exact: true });
  await draft.fill("A draft before going back.");
  await page.getByText("Session history", { exact: true }).click();
  const start = button(page, "New session");
  try {
    await start.click();
    await expect.poll(() => Boolean(first)).toBe(true);
    await page.goBack();
    await expect(page).toHaveURL(linkToSaved);
    await expect(start).toBeEnabled({ timeout: 3000 });
    release();
    await expect.poll(() => first.failure()?.errorText).toContain("ABORTED");
    await expect(draft).toHaveValue("A draft before going back.");
    await expect(page.getByText(items[1].patient_text)).toBeVisible();
  } finally {
    release();
  }
});

test("a late resume response cannot display another account’s exercise", async ({
  page,
}) => {
  const auth = await installAuthenticatedBrowser(page, { hasOpenAiKey: true });
  await routes(page);
  let release!: () => void;
  const pending = new Promise<void>((res) => {
    release = res;
  });
  let calls = 0;
  let original!: Request;
  await page.route("**/api/v1/me/practice-resume", async (r) => {
    if (++calls !== 1) return fulfillJson(r, null);
    original = r.request();
    await pending;
    await r.fulfill({
      json: {
        task_id: task.id,
        title: "Earlier private session",
        session_id: current.id,
      },
      headers: { "x-resume-test": "earlier" },
    });
  });
  await page.goto("/");
  await expect.poll(() => calls).toBe(1);
  await switchLearner(page, auth);
  await expect.poll(() => calls).toBeGreaterThan(1);
  release();
  const result = await original.response();
  if (result) {
    expect(result.headers()["x-resume-test"]).toBe("earlier");
    expect(await result.finished()).toBeNull();
  } else {
    expect(original.failure()?.errorText).toContain("ABORTED");
  }
  await expect(link(page, "Try this exercise")).toBeVisible();
  await expect(page.getByText("Earlier private session")).toHaveCount(0);
  await expect(link(page, "Resume practice")).toHaveCount(0);
});

test("French on tablet suggests the matching exercise, keeps the whole library and handles missing titles", async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 920 });
  await page.addInitScript(() => localStorage.setItem("i18nextLng", "fr"));
  await installAnonymousBrowser(page);
  await routes(page);
  await page.goto("/");
  await expect(link(page, "Essayer cet exercice")).toHaveAttribute(
    "href",
    "/practice/fr",
  );
  await expect(page.locator(".studio-task")).toHaveCount(3);
  await fit(page);
  await shot(page, "09-french");
  await page.route("**/api/v1/tasks/fr*", (r) =>
    fulfillJson(r, { error: "Unavailable" }, 404),
  );
  await link(page, "Essayer cet exercice").click();
  await expect(page.locator(".exercise-destination a")).toHaveAttribute(
    "href",
    "/",
  );
  await expect(button(page, "Se connecter")).toBeEnabled();
  await fit(page);
});

test("sound check is opt-in, stops local input and preserves a typed draft", async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 360, height: 820 },
  });
  try {
    const page = await context.newPage();
    await installAuthenticatedBrowser(page, { hasOpenAiKey: true });
    await routes(page);
    await page.addInitScript(() => {
      const records = { requests: 0, stops: 0, active: 0, contexts: 0 };
      Object.assign(window, { records });
      const original = window.AudioContext;
      class TestContext extends original {
        constructor() {
          super();
          records.contexts++;
        }
        close() {
          records.contexts--;
          return super.close();
        }
      }
      window.AudioContext = TestContext;
      Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
        value: async () => {
          records.requests++;
          const ctx = new original(),
            dst = ctx.createMediaStreamDestination(),
            osc = ctx.createOscillator();
          osc.connect(dst);
          osc.start();
          await ctx.resume();
          records.active++;
          const track = dst.stream.getAudioTracks()[0];
          const stop = track.stop.bind(track);
          track.stop = () => {
            records.stops++;
            records.active--;
            stop();
            osc.stop();
            void ctx.close();
          };
          return dst.stream;
        },
      });
    });
    const read = () =>
      page.evaluate(
        () =>
          (window as unknown as { records: Record<string, number> }).records,
      );
    const writes: { method: string; url: string; body: string | null }[] = [];
    page.on("request", (r) => {
      if (r.method() !== "GET") {
        writes.push({ method: r.method(), url: r.url(), body: r.postData() });
      }
    });
    await page.goto(practice);
    await page.getByRole("radio", { name: /^Type/ }).check();
    await page
      .getByLabel("Written response", { exact: true })
      .fill("A draft remains here.");
    await page.getByRole("radio", { name: /^Speak/ }).check();
    await button(page, "Check sound").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await button(page, "Play test tone").click();
    await expect(dialog.getByRole("status")).toContainText("Did you hear");
    expect((await read()).requests).toBe(0);
    await button(page, "Test microphone").click();
    await expect(dialog.getByRole("status")).toContainText("Speak now");
    await expect
      .poll(async () =>
        Number(await dialog.getByRole("meter").getAttribute("aria-valuenow")),
      )
      .toBeGreaterThan(0);
    await fit(page);
    await shot(page, "10-device");
    await expect(dialog.getByRole("status")).toContainText("Sound detected");
    expect(await read()).toEqual({
      requests: 1,
      stops: 1,
      active: 0,
      contexts: 0,
    });
    await button(page, "Test microphone").click();
    await expect(dialog.getByRole("status")).toContainText("Speak now");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    expect(await read()).toEqual({
      requests: 2,
      stops: 2,
      active: 0,
      contexts: 0,
    });
    await button(page, "Check sound").click();
    await button(page, "Type instead").click();
    const input = page.getByLabel("Written response", { exact: true });
    await expect(input).toBeFocused();
    await expect(input).toHaveValue("A draft remains here.");
    // Neither the recording, the meter reading nor the draft may leave the browser.
    // Verify the complete destination and payload of both participation events.
    expect(
      writes.map((request) => ({
        ...request,
        body: JSON.parse(request.body ?? "null"),
      })),
    ).toEqual(
      ["resume", "sound"].map((activity) => ({
        method: "POST",
        url: new URL("/api/v1/me/progress", page.url()).href,
        body: { activity, day: expect.any(Number), slot: 1 },
      })),
    );
  } finally {
    await context.close();
  }
});

test("microphone denial, quiet input, late permission and missing devices have a safe exit", async ({
  page,
}) => {
  await installAuthenticatedBrowser(page, { hasOpenAiKey: true });
  await routes(page);
  await page.addInitScript(() => {
    let attempt = 0;
    const events = { stops: 0 };
    Object.assign(window, { events });
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      configurable: true,
      value: async () => {
        if (++attempt === 1)
          throw new DOMException("denied", "NotAllowedError");
        const ctx = new AudioContext(),
          destination = ctx.createMediaStreamDestination();
        const track = destination.stream.getAudioTracks()[0],
          stop = track.stop.bind(track);
        track.stop = () => {
          events.stops++;
          stop();
          void ctx.close();
        };
        if (attempt === 3)
          await new Promise<void>((resolve) => {
            Object.assign(window, { grant: resolve });
          });
        return destination.stream;
      },
    });
  });
  const stops = () =>
    page.evaluate(
      () => (window as unknown as { events: { stops: number } }).events.stops,
    );
  await page.goto(practice);
  await button(page, "Check sound").click();
  const dialog = page.getByRole("dialog");
  await button(page, "Test microphone").click();
  await expect(dialog.getByRole("status")).toContainText(
    "Microphone access is off",
  );
  await button(page, "Test microphone").click();
  await expect(dialog.getByRole("status")).toContainText("Very little sound");
  expect(await stops()).toBe(1);
  await button(page, "Test microphone").click();
  await expect(dialog.getByRole("status")).toContainText(
    "Waiting for microphone",
  );
  await button(page, "Done").click();
  await page.evaluate(() =>
    (window as unknown as { grant: () => void }).grant(),
  );
  await expect.poll(stops).toBe(2);
  await page.evaluate(
    () =>
      Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
        value: undefined,
      }) && undefined,
  );
  await button(page, "Check sound").click();
  await button(page, "Test microphone").click();
  await expect(dialog.getByRole("status")).toContainText("couldn’t use");
  await button(page, "Type instead").click();
  await expect(
    page.getByLabel("Written response", { exact: true }),
  ).toBeFocused();
});

test("3D loads the model alongside the renderer only on request and cancels on exit", async ({
  page,
}) => {
  await installAuthenticatedBrowser(page, { hasOpenAiKey: true });
  await routes(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  let release!: () => void;
  const blocked = new Promise<void>((r) => {
    release = r;
  });
  let modules = 0,
    models = 0;
  await page.route(/\/patientScene(\.ts|-[\w-]+\.js)(\?.*)?$/, async (r) => {
    modules++;
    await blocked;
    await r.continue();
  });
  await page.route("**/avatars/patient-violet.glb", async (r) => {
    models++;
    await blocked;
    await r.abort();
  });
  await page.goto(practice);
  await expect(button(page, "Show 3D patient")).toBeVisible();
  expect([models, modules]).toEqual([0, 0]);
  await button(page, "Show 3D patient").click();
  await expect.poll(() => [models, modules]).toEqual([1, 1]);
  await button(page, "Hide 3D patient").click();
  release();
  await expect(page.locator(".patient-avatar-frame")).toHaveCount(0);
  await button(page, "Show 3D patient").click();
  await expect(page.locator(".patient-avatar-frame")).toHaveAttribute(
    "data-avatar-view",
    "unavailable",
  );
  await expect(page.locator("#current-prompt")).toContainText(
    items[1].patient_text,
  );
});

test("French sign-in and family navigation fit even while a wider fallback font is in use", async ({
  page,
}) => {
  await installAnonymousBrowser(page);
  await routes(page);
  await page.addInitScript(() => localStorage.setItem("i18nextLng", "fr"));
  await page.goto("/");
  // Wider glyphs can push the last tap target past the viewport while fonts swap.
  await page.addStyleTag({
    content: ".studio-brand, .qt-login { letter-spacing: .06em !important }",
  });
  const login = link(page, "Se connecter");
  const menu = button(page, "Menu");
  for (const width of [320, 345, 360, 375, 390, 428, 440, 450, 510, 520]) {
    await page.setViewportSize({ width, height: 850 });
    await expect(menu).toBeVisible();
    await expect(login).toBeVisible();
    // Test reachability as fonts settle, without pinning a logo or glyph to a pixel.
    await expect(menu).toBeInViewport();
    await menu.click({ trial: true });
    await login.click({ trial: true });
    await fit(page);
  }
  await page.setViewportSize({ width: 320, height: 760 });
  await menu.click();
  const drawer = page.getByRole("dialog");
  await expect(
    drawer.getByRole("link", { name: "Ma pratique" }),
  ).toHaveAttribute("href", "/plan");
  await expect(
    drawer.getByRole("link", { name: /QuotiLearn/ }),
  ).toHaveAttribute("href", "https://quotilearn.com/");
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
});

for (const lang of ["en", "fr"]) {
  test(
    "guided sample is private, keyboard accessible and optional in " + lang,
    async ({ page }) => {
      await installAnonymousBrowser(page);
      await routes(page);
      await page.route("**/api/v1/tasks/fr*", (r) =>
        fulfillJson(r, alternative),
      );
      await page.addInitScript(
        (language) => localStorage.setItem("i18nextLng", language),
        lang,
      );
      const posts: string[] = [];
      page.on("request", (request) => {
        if (request.method() === "POST") posts.push(request.url());
      });
      await page.goto("/?q=reflect");
      const opener = button(
        page,
        lang === "en" ? "Try a guided sample" : "Essayer un exemple guidé",
      );
      const modal = page.locator("dialog.guided-sample");
      const example = "A rehearsal that must never be sent";
      for (const width of [360, 768, 1200]) {
        await page.setViewportSize({ width, height: 850 });
        await opener.focus();
        await page.keyboard.press("Enter");
        await expect(modal).toBeVisible();
        const replies = modal.locator("fieldset button");
        await expect(replies).toHaveCount(3);
        await fit(page);
        await shot(page, "sample-" + lang + "-" + width);
        await replies.nth(1).click();
        await expect(modal.locator("h3")).toBeFocused();
        const notes = modal.locator("textarea");
        await notes.fill(example);
        await modal.locator("summary").click();
        await expect(modal.locator("details blockquote")).toBeVisible();
        await shot(page, "reflect-" + lang + "-" + width);
        await expect(modal.locator("footer a")).toHaveAttribute(
          "href",
          lang === "en" ? practice : "/practice/fr",
        );
        await modal.locator("footer button").click();
        await expect(replies.first()).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(notes).toHaveValue(example);
        expect(
          await modal.evaluate((e) => e.scrollWidth - e.clientWidth),
        ).toBeLessThanOrEqual(1);
        await page.keyboard.press("Escape");
        await expect(opener).toBeFocused();
        await expect(page).toHaveURL(/q=reflect/);
      }
      expect(posts).toEqual([]);
      expect(
        await page.evaluate(() =>
          JSON.stringify([localStorage, sessionStorage]),
        ),
      ).not.toContain(example);
      await opener.click();
      await modal.locator("fieldset button").last().click();
      await expect(modal.locator("textarea")).toHaveValue("");
      await modal.locator("footer a").click();
      await expect(page.locator(".exercise-destination")).toContainText(
        lang === "en" ? task.title : alternative.title,
      );
    },
  );
}
test("one normalized catalogue query, deferred filters, retry and safe recovery for unavailable exercises", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 850 });
  await installAuthenticatedBrowser(page, { hasOpenAiKey: true });
  await routes(page);
  const calls: URL[] = [];
  page.on("request", (req) => {
    const url = new URL(req.url());
    if (url.pathname === "/api/v1/tasks") calls.push(url);
  });
  let tags = 0,
    domains = 0;
  await page.route("**/api/v1/tasks/tags", (r) =>
    ++tags === 1
      ? fulfillJson(r, {}, 503)
      : fulfillJson(r, { tags: ["coping", "empathy"] }),
  );
  await page.route("**/api/v1/tasks/skill-domains", (r) => {
    domains++;
    return fulfillJson(r, { skill_domains: ["Communication"] });
  });
  await page.route("**/api/v1/tasks/reflect*", (r) => fulfillJson(r, {}, 404));
  await page.goto(
    "/?q=focus&tag=empathy&tag=coping&tag=empathy&difficulty_min=2&sort=oldest",
  );
  await expect(page.locator(".studio-task")).toHaveCount(3);
  expect(calls).toHaveLength(1);
  expect(Object.fromEntries(calls[0].searchParams)).toEqual({
    q: "focus",
    published: "1",
    difficulty_min: "2",
    tags: "coping,empathy",
    sort: "oldest",
  });
  expect([tags, domains]).toEqual([0, 0]);
  await button(page, "Advanced").click();
  await button(page, "Retry filters").click();
  await expect.poll(() => tags).toBe(2);
  expect(domains).toBe(1);
  const panel = page.locator("#library-advanced-panel");
  const tag = panel.getByRole("button", { name: "coping", exact: true });
  await expect(tag).toHaveAttribute("aria-pressed", "true");
  await tag.focus();
  await page.keyboard.press("Space");
  await expect(tag).toHaveAttribute("aria-pressed", "false");
  await expect(
    panel.getByRole("combobox", { name: "Minimum difficulty" }),
  ).toHaveValue("2");
  await panel
    .getByRole("combobox", { name: "Maximum difficulty" })
    .selectOption("4");
  await button(page, "Apply filters").click();
  await expect(page).toHaveURL(/difficulty_max=4/);
  await fit(page);
  await button(page, "Clear search").click();
  await expect(page.getByRole("searchbox")).toBeFocused();
  await expect(page.locator(".studio-task")).toHaveCount(3);
  const search = page.getByRole("searchbox");
  await search.pressSequentially("two words");
  await expect(search).toHaveValue("two words");
  await expect(page.locator(".studio-task")).toHaveCount(3);
  expect(calls.at(-1)?.searchParams.get("q")).toBe("two words");
  const before = page.url();
  const taskLink = page.getByRole("link", {
    name: "View details — " + task.title,
  });
  await taskLink.click();
  await expect(page.getByRole("alert")).toContainText("Task not found.");
  await link(page, "Back to library").click();
  await expect(page).toHaveURL(before);
  await expect(taskLink).toBeVisible();
  await page.route("**/api/v1/tasks/reflect*", (r) => fulfillJson(r, {}, 503));
  await taskLink.click();
  await expect(page.getByRole("alert").getByRole("button")).toBeVisible();
  await page.route("**/api/v1/tasks/reflect*", (r) => fulfillJson(r, task));
  await page.getByRole("alert").getByRole("button").click();
  await expect(page.getByRole("heading", { name: task.title })).toBeVisible();
});

test("start recovery keeps a quiet draft and carries one real feedback criterion to the following prompt", async ({
  page,
}) => {
  await installAuthenticatedBrowser(page, { hasOpenAiKey: true });
  await routes(page);
  await page.route("**/api/v1/sessions?*", (r) => fulfillJson(r, []));
  let starts = 0;
  await page.route("**/api/v1/sessions/start", (r) =>
    ++starts === 1
      ? fulfillJson(r, {}, 503)
      : fulfillJson(r, { session_id: current.id, items }),
  );
  const requests: Array<Record<string, unknown>> = [];
  const text = "It sounds hard to bring this up.";
  await page.route("**/api/v1/practice/run", (r) => {
    requests.push(r.request().postDataJSON());
    return fulfillJson(r, {
      requestId: "test",
      attemptId: "try-1",
      transcript: { text },
      score_trust: "cloud_trusted",
      ...(requests.length === 1
        ? { errors: [{ stage: "scoring", message: "Slow connection" }] }
        : {
            scoring: {
              provider: { kind: "openai", model: "test" },
              evaluation: {
                criterion_scores: [
                  {
                    criterion_id: "one",
                    score: 3,
                    rationale_short: "Names the feeling.",
                  },
                ],
                overall: {
                  score: 3,
                  pass: true,
                  summary_feedback: "Reflective.",
                  what_to_improve_next: ["Leave room for a correction."],
                },
              },
            },
          }),
    });
  });
  await page.goto(practice);
  await button(page, "Try starting again").click();
  await page.setViewportSize({ width: 360, height: 806 });
  await button(page, "Write quietly").click();
  const reply = page.getByLabel("Written response");
  await expect(reply).toBeFocused();
  await expect(reply).toBeInViewport({ ratio: 1 });
  await expect(button(page, "Evaluate written response")).toBeInViewport({
    ratio: 1,
  });
  await reply.fill(text);
  await button(page, "Return to speaking").click();
  await expect(button(page, "Start recording")).toBeVisible();
  await button(page, "Write quietly").click();
  await expect(reply).toHaveValue(text);
  await button(page, "Evaluate written response").click();
  await button(page, "Retry feedback").click();
  const focus = page.getByRole("combobox", {
    name: "Choose one skill for your next reply",
  });
  await focus.selectOption("one");
  await button(page, "Rehearse this skill").click();
  const reminder = page.locator("#practice-response .practice-target");
  await expect(reminder).toContainText("Name the feeling");
  await shot(page, "criterion");
  await button(page, "Next example").last().click();
  await expect(page.locator("#current-prompt")).toContainText(
    items[1].patient_text,
  );
  await expect(reminder).toContainText("Name the feeling");
  await expect(reply).toHaveValue("");
  await button(page, "Clear focus").click();
  await expect(reminder).toHaveCount(0);
  expect(requests).toHaveLength(2);
  expect(requests[1].attempt_id).toBe("try-1");
  expect(starts).toBe(2);
});

test("direct signup can choose a public exercise and reach it in a fresh browser", async ({
  page,
  browser,
  baseURL,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await installAnonymousBrowser(page);
  const started = await routes(page);
  const lists: URL[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname === "/api/v1/tasks") lists.push(url);
  });
  let first = "",
    again = "";
  await page.route("**/api/auth/sign-up/email", (r) => {
    first = r.request().postDataJSON().callbackURL;
    return fulfillJson(r, {
      token: null,
      user: { ...createManagedSession().user, emailVerified: false },
    });
  });
  await page.route("**/api/auth/send-verification-email", (r) => {
    again = r.request().postDataJSON().callbackURL;
    return fulfillJson(r, { status: true });
  });
  await page.goto("/signup");
  const toggle = page.locator(".registration-choice");
  await expect(toggle).toHaveAccessibleName(/Choose a first exercise/);
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(lists).toHaveLength(0);
  await credentials(page);
  await toggle.press("Enter");
  const choices = page.locator(".registration-option");
  await expect(choices).toHaveCount(2);
  expect(lists).toHaveLength(1);
  expect(Object.fromEntries(lists[0].searchParams)).toEqual({
    language: "en",
    published: "1",
    sort: "difficulty_asc",
    limit: "3",
  });
  await expect(choices.first()).toContainText(task.title);
  await fit(page);
  await expectNoSeriousAccessibilityViolations(page);
  await choices.first().press("Escape");
  await expect(toggle).toBeFocused();
  await toggle.press("Space");
  await choices.last().press("Enter");
  await expect(toggle).toContainText("A more difficult exercise");
  await toggle.click();
  await button(page, "Choose later in the library").click();
  await expect(toggle).toHaveAccessibleName(/Choose a first exercise/);
  await toggle.press("Enter");
  await choices.first().press("Space");
  await expect(toggle).toBeFocused();
  await expect(toggle).toContainText(task.title);
  await expect(page.locator("#auth-password")).not.toHaveValue("");
  await page.locator("#auth-confirm").fill("different passphrase");
  await button(page, "Create an account").click();
  await expect(page.locator("#auth-error")).toBeVisible();
  expect(first).toBe("");
  await expect(toggle).toContainText(task.title);
  await page.locator("#auth-confirm").fill("a synthetic practice passphrase");
  await button(page, "Create an account").press("Enter");
  await expect(page.locator(".exercise-destination")).toContainText(task.title);
  await expect(link(page, "Back to sign in")).toHaveAttribute(
    "href",
    "/login?returnTo=%2Fpractice%2Freflect",
  );
  const url = new URL(first);
  expect(url.origin).toBe(new URL(baseURL!).origin);
  expect(url.pathname).toBe("/login");
  expect([...url.searchParams]).toEqual([
    ["returnTo", practice],
    ["verified", "1"],
    ["lang", "en"],
  ]);
  expect(url.hash).toBe("");
  await page.locator("#language-select").selectOption("fr");
  await page.locator(".auth-confirmation button").click();
  await expect.poll(() => again).toBe(first);
  // Asking for a new link after an early sign-in must keep the original
  // exercise and language, even when the interface has since switched.
  await page.route("**/api/auth/sign-in/email", (r) =>
    fulfillJson(
      r,
      { code: "EMAIL_NOT_VERIFIED", message: "Verification required" },
      403,
    ),
  );
  await page.locator(".auth-confirmation a").click();
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fpractice%2Freflect$/);
  await page.locator("#auth-email").fill("learner@example.test");
  await page.locator("#auth-password").fill("a synthetic practice passphrase");
  await page.locator(".auth-form button[type=submit]").click();
  again = "";
  await page.locator("#auth-error button").click();
  await expect(page.locator(".auth-confirmation")).toBeVisible();
  expect(again).toBe(first);
  expect(started()).toBe(0);
  expect(lists).toHaveLength(1);
  const fresh = await browser.newPage({
    baseURL,
    locale: "fr-FR",
    viewport: { width: 360, height: 880 },
  });
  try {
    const auth = await installAnonymousBrowser(fresh);
    const starts = await routes(fresh, true);
    await fresh.route("**/api/auth/sign-in/email", (r) => {
      const session = createManagedSession();
      auth.setSession(session);
      return fulfillJson(r, { token: "synthetic", user: session.user });
    });
    await fresh.goto(again);
    await expect(fresh.locator(".exercise-destination")).toContainText(
      task.title,
    );
    await expect(fresh.locator("html")).toHaveAttribute("lang", "en");
    expect(starts()).toBe(0);
    await credentials(fresh);
    await button(fresh, "Sign in").click();
    await expect(
      fresh.getByRole("dialog").locator(".exercise-destination"),
    ).toContainText(task.title);
    await button(fresh, "Studio connection").click();
    await expect(fresh.getByRole("dialog")).toHaveCount(0);
    await expect(fresh).toHaveURL(/\/practice\/reflect$/);
    await expect(fresh.getByText(items[0].patient_text)).toBeVisible();
    await fresh.getByRole("radio", { name: /^Type/ }).check();
    await fresh.locator("#typed-practice-response").fill("A synthetic reply.");
    await expect(button(fresh, "Evaluate written response")).toBeEnabled();
    await fit(fresh);
    expect(starts()).toBe(1);
  } finally {
    await fresh.close();
  }
});

test("French direct signup remains available through slow, failed and empty suggestions and keeps the library default", async ({
  page,
  browser,
  baseURL,
}) => {
  await installAnonymousBrowser(page);
  await routes(page);
  await page.setViewportSize({ width: 360, height: 880 });
  await page.addInitScript(() => localStorage.setItem("i18nextLng", "fr"));
  let attempts = 0,
    callback = "";
  let release!: () => void;
  const delayed = new Promise<void>((r) => {
    release = r;
  });
  await page.route("**/api/v1/tasks?*", async (r) => {
    attempts++;
    if (attempts === 1) {
      await delayed;
      return fulfillJson(r, {}, 503);
    }
    return fulfillJson(r, []);
  });
  await page.route("**/api/auth/sign-up/email", (r) => {
    callback = r.request().postDataJSON().callbackURL;
    return fulfillJson(r, {
      token: null,
      user: { ...createManagedSession().user, emailVerified: false },
    });
  });
  await page.goto("/signup");
  const submit = button(page, "Créer un compte");
  await expect(submit).toBeEnabled();
  await expect(submit).toBeInViewport({ ratio: 1 });
  await expect(page.locator("form button[type=submit]")).toHaveCount(1);
  expect(attempts).toBe(0);
  await page.locator(".registration-choice").press("Enter");
  await expect(page.getByText(/Recherche d’exercices/)).toBeVisible();
  await expect(submit).toBeEnabled();
  release();
  await expect(
    page.getByText(/Impossible de charger les exercices/),
  ).toBeVisible();
  await button(page, "Réessayer").press("Enter");
  await expect(page.getByText(/Aucun exercice en français/)).toBeVisible();
  await fit(page);
  await button(page, "Choisir plus tard dans la bibliothèque").press("Enter");
  await page.locator("#auth-email").fill("new@example.test");
  for (const id of ["#auth-password", "#auth-confirm"])
    await page.locator(id).fill("a synthetic practice passphrase");
  await submit.click();
  await expect(page.locator(".verification-guide")).toContainText(
    "bibliothèque",
  );
  expect(new URL(callback).search).toBe("?returnTo=%2F&verified=1&lang=fr");
  await expect(page.locator(".auth-confirmation a")).toHaveAttribute(
    "href",
    "/login",
  );
  expect(attempts).toBe(2);
  const fresh = await browser.newPage({
    baseURL,
    locale: "en-US",
    viewport: { width: 1100, height: 900 },
  });
  try {
    const auth = await installAnonymousBrowser(fresh);
    await routes(fresh);
    await fresh.goto(callback);
    await expect(button(fresh, "Se connecter")).toBeEnabled();
    await expect(fresh.locator("html")).toHaveAttribute("lang", "fr");
    await fresh.locator("#language-select").selectOption("en");
    await fresh.reload();
    await expect(button(fresh, "Sign in")).toBeEnabled();
    await expect(fresh.locator("html")).toHaveAttribute("lang", "en");
    await fresh.route("**/api/auth/sign-in/email", (r) => {
      const session = createManagedSession();
      auth.setSession(session);
      return fulfillJson(r, { token: "synthetic", user: session.user });
    });
    await credentials(fresh);
    await button(fresh, "Sign in").click();
    await expect(link(fresh, "Try this exercise")).toBeVisible();
    await expect(fresh).toHaveURL(baseURL! + "/");
  } finally {
    await fresh.close();
  }
});

test("switching language while choosing never offers stale results or replaces an explicit choice", async ({
  page,
}) => {
  await installAnonymousBrowser(page);
  await routes(page);
  await page.setViewportSize({ width: 1120, height: 900 });
  let finish!: () => void;
  const delay = new Promise<void>((r) => {
    finish = r;
  });
  let requested = false;
  await page.route("**/api/v1/tasks?*", async (r) => {
    if (new URL(r.request().url()).searchParams.get("language") === "en") {
      requested = true;
      await delay;
      return fulfillJson(r, [task]);
    }
    return fulfillJson(r, [
      alternative,
      { ...alternative, id: "more", title: "É".repeat(135) },
    ]);
  });
  await page.goto("/signup?returnTo=%2F");
  const toggle = page.locator(".registration-choice");
  await toggle.click();
  await expect.poll(() => requested).toBe(true);
  await page.locator("#language-select").selectOption("fr");
  const choice = page.locator(".registration-option").first();
  await expect(choice).toContainText(alternative.title);
  const late = page.waitForResponse((r) => r.url().includes("language=en"));
  finish();
  await (await late).finished();
  await page.setViewportSize({ width: 768, height: 940 });
  await expect(choice).toContainText(alternative.title);
  await expect(page.getByText(task.title)).toHaveCount(0);
  await fit(page);
  await choice.press("Enter");
  await page.setViewportSize({ width: 1120, height: 900 });
  await page.locator("#language-select").selectOption("en");
  await expect(toggle).toContainText(alternative.title);
  await expect(link(page, "Back to sign in")).toHaveAttribute(
    "href",
    "/login?returnTo=%2Fpractice%2Ffr",
  );
  for (const target of ["/history", "/practice/reflect", "//example.com"]) {
    await page.goto("/signup?returnTo=" + encodeURIComponent(target));
    await expect(page.locator("#auth-email")).toBeVisible();
    await expect(toggle).toHaveCount(0);
  }
});
