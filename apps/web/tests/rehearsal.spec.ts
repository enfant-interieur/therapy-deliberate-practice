import { recordedPhrases } from "../src/pages/rehearsal/recordedPhrases";
import { expect, test, type Page } from "@playwright/test";
import {
  installAnonymousBrowser,
  fulfillJson,
  expectNoSeriousAccessibilityViolations,
} from "./fixtures";

async function openBrowser(page: Page) {
  await installAnonymousBrowser(page);
  await page.route("**/api/v1/admin/whoami", (route) =>
    fulfillJson(route, { isAdmin: false }),
  );
  await page.route("**/api/v1/tasks**", (route) =>
    fulfillJson(
      route,
      route.request().url().includes("/languages")
        ? { languages: ["fr", "en"] }
        : [],
    ),
  );
  const clips: string[] = [],
    models: string[] = [],
    writes: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.endsWith(".mp3")) clips.push(path);
    if (path.endsWith(".glb")) models.push(path);
    if (
      !["GET", "HEAD"].includes(request.method()) ||
      path.startsWith("/api/v1/tts/") ||
      path.startsWith("/api/v1/practice/")
    )
      writes.push(path);
  });
  return { clips, models, writes };
}
const recording = (page: Page) => page.locator(".rehearsal audio");
const frame = (page: Page) => page.locator(".patient-avatar-frame");
const character = (page: Page, id: string) =>
  page.locator('.patient-characters input[value="' + id + '"]');
const fit = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBeLessThanOrEqual(1);
const paused = (page: Page) =>
  expect(recording(page)).toHaveJSProperty("paused", true);

test("a guest can hear the selected story, change shots and compare private replies", async ({
  page,
}) => {
  test.slow();
  const { clips, models, writes } = await openBrowser(page);
  // A rehearsal should not need a decoder or a background analysis worker.
  await page.addInitScript(() => {
    Object.defineProperty(window, "OfflineAudioContext", { value: undefined });
  });
  let releaseModel!: () => void;
  const hold = new Promise<void>((resolve) => {
    releaseModel = resolve;
  });
  await page.route("**/avatars/patient-violet.glb", async (route) => {
    await hold;
    await route.continue();
  });
  await page.goto("/?q=reflect");
  const link = page.getByRole("link", { name: "Try 3D practice" });
  await expect(link).toBeVisible();
  expect(clips).toEqual([]);
  expect(models).toEqual([]);
  await link.focus();
  await page.keyboard.press("Enter");
  const scene = frame(page),
    voice = recording(page);
  const opening = scene.locator(".patient-opening img");
  try {
    await expect(opening).toBeVisible();
    await expect(opening).toHaveAttribute(
      "src",
      "/avatars/scenes/office-still.webp",
    );
    await expect(scene).toHaveAttribute("data-avatar-view", "loading");
    await paused(page);
  } finally {
    releaseModel();
  }
  await expect(scene).toHaveAttribute("data-avatar-view", "ready", {
    timeout: 24000,
  });
  await expect(scene).toHaveAttribute("data-analysis", "synced", {
    timeout: 14000,
  });
  await expect(opening).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Practice with Violet" }),
  ).toBeFocused();
  await paused(page);
  expect(clips).toEqual(["/rehearsal/violet-en.mp3"]);
  expect(models).toEqual(["/avatars/patient-violet.glb"]);
  await page.getByRole("button", { name: "Play patient audio" }).click();
  await expect
    .poll(() => voice.evaluate((el: HTMLAudioElement) => el.currentTime))
    .toBeGreaterThan(0.17);
  await page.getByRole("button", { name: "Pause patient audio" }).click();
  await paused(page);
  const position = await voice.evaluate(
    (el: HTMLAudioElement) => el.currentTime,
  );
  await page.getByRole("radio", { name: "Bench", exact: true }).check();
  await expect(scene).toHaveAttribute("data-environment", "bench");
  await page.getByRole("radio", { name: "Dialogue", exact: true }).check();
  await expect(scene).toHaveAttribute("data-framing", "dialogue");
  await expect(voice).toHaveJSProperty("currentTime", position);
  expect(clips).toHaveLength(1);
  const first = "First rehearsal, only on this page.",
    second = "Second private rehearsal.";
  const field = page.locator(".rehearsal-reply textarea");
  await field.fill(first);
  await page.getByRole("button", { name: "Compare with an example" }).click();
  await expect(
    page.getByRole("heading", { name: "One possible response" }),
  ).toBeFocused();
  await page.getByText("First response", { exact: true }).click();
  await expect(page.locator(".rehearsal-example details p")).toHaveText(first);
  await field.fill(second);
  await page.getByRole("button", { name: "Compare your responses" }).click();
  await expect(page.locator(".rehearsal-comparison dd")).toHaveText([
    first,
    second,
  ]);
  await character(page, "malik").check();
  await expect(
    page.getByRole("heading", { name: "Practice with Malik" }),
  ).toBeVisible();
  await expect(field).toHaveValue("");
  await expect(scene).toHaveAttribute("data-analysis", "synced");
  await paused(page);
  expect(clips.at(-1)).toBe("/rehearsal/malik-en.mp3");
  await character(page, "violet").check();
  await expect(page.locator(".rehearsal-comparison dd")).toHaveText([
    first,
    second,
  ]);
  expect(
    await page.evaluate(() =>
      JSON.stringify([localStorage, sessionStorage, history.state]),
    ),
  ).not.toContain(first);
  await expectNoSeriousAccessibilityViolations(page);
  await page.getByRole("link", { name: "Back to library" }).click();
  await expect(page).toHaveURL(/\/\?q=reflect$/);
  await link.click();
  await expect(field).toHaveValue("");
  expect(writes).toEqual([]);
});

test("starting aloud keeps a later written revision when the first response is added", async ({
  page,
}) => {
  const { writes } = await openBrowser(page);
  await page.goto("/rehearsal/");
  const field = page.locator(".rehearsal-reply textarea");
  const compare = page.getByRole("button", { name: "Compare with an example" });
  const finish = page.getByRole("button", { name: "Compare your responses" });
  await compare.click();
  await expect(finish).toHaveCount(0);
  await field.fill("Second version.");
  await page.getByRole("button", { name: "Write my first response" }).click();
  await expect(field).toBeFocused();
  await field.fill("Spoken version.");
  await compare.click();
  await expect(field).toHaveValue("Second version.");
  await finish.click();
  await expect(page.locator(".rehearsal-comparison dd")).toHaveText([
    "Spoken version.",
    "Second version.",
  ]);
  expect(writes).toEqual([]);
});

test("the voice can fail and recover without interrupting reading or mixing drafts between languages", async ({
  page,
}) => {
  const { clips, models, writes } = await openBrowser(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route(
    "**/rehearsal/violet-en.mp3",
    (route) => route.fulfill({ status: 503, body: "" }),
    { times: 1 },
  );
  await page.goto("/rehearsal");
  await expect(page.locator("#rehearsal-line")).toContainText(
    "Maybe I'm asking",
  );
  await expect(recording(page)).toHaveCount(0);
  const field = page.locator(".rehearsal-reply textarea");
  await field.fill("My own response");
  await page.getByRole("button", { name: "Retry audio" }).click();
  await paused(page);
  await expect(field).toHaveValue("My own response");
  await page.getByRole("button", { name: "Play patient audio" }).click();
  await expect(recording(page)).toHaveJSProperty("paused", false);
  const original = await recording(page).elementHandle();
  await page.locator("#language-select").selectOption("fr");
  await expect(page.locator("#rehearsal-line")).toContainText("J’en demande");
  await expect(field).toHaveValue("");
  await paused(page);
  expect(
    await original?.evaluate((el) => (el as HTMLAudioElement).paused),
  ).toBe(true);
  expect(clips.at(-1)).toBe("/rehearsal/violet-fr.mp3");
  await field.fill("Ma réponse");
  await page.locator("#language-select").selectOption("en");
  await expect(field).toHaveValue("My own response");
  await expect(page.locator(".patient-still img")).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);
  expect(models).toEqual([]);
  expect(writes).toEqual([]);
});

test("a phone can change speakers during a delayed voice download and expand a reduced-motion scene", async ({
  browser,
}) => {
  const context = await browser.newContext({
    hasTouch: true,
    viewport: { width: 320, height: 710 },
    locale: "fr-FR",
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  try {
    const { models, writes } = await openBrowser(page);
    await page.addInitScript(() =>
      Object.defineProperty(Element.prototype, "requestFullscreen", {
        value: undefined,
      }),
    );
    let complete!: () => void;
    const pending = new Promise<void>((resolve) => {
      complete = resolve;
    });
    await page.route("**/rehearsal/malik-fr.mp3", async (route) => {
      await pending;
      await route.continue();
    });
    await page.goto("/rehearsal");
    await expect(frame(page)).toHaveAttribute("data-avatar-view", "portrait");
    await paused(page);
    const playing = page.locator(".patient-play");
    await playing.tap();
    await expect(recording(page)).toHaveJSProperty("paused", false);
    const requested = page.waitForRequest("**/rehearsal/malik-fr.mp3");
    await character(page, "malik").tap();
    await requested;
    await character(page, "violet").tap();
    await expect(page.locator("#rehearsal-line")).toContainText("J’en demande");
    await paused(page);
    const source = await recording(page).getAttribute("src");
    complete();
    await expect
      .poll(() => recording(page).evaluate((a: HTMLAudioElement) => a.duration))
      .toBeGreaterThan(5);
    await page.getByRole("button", { name: "Écouter phrase par phrase" }).tap();
    await expect(page.locator(".phrase-line")).toContainText(
      "Écouter la phrase 1 sur 4",
    );
    await fit(page);
    await page.setViewportSize({ width: 844, height: 390 });
    await page.locator(".patient-expand").tap();
    await expect(page.locator(".patient-stage")).toHaveAttribute(
      "data-compact",
      "true",
    );
    await expect(playing).toBeInViewport();
    await expect(page.locator(".phrase-line")).toBeInViewport();
    await playing.tap();
    await expect
      .poll(() =>
        recording(page).evaluate((a: HTMLAudioElement) => a.currentTime),
      )
      .toBeGreaterThan(0.1);
    await page.locator(".patient-expand").tap();
    await page.setViewportSize({ width: 320, height: 710 });
    await expect(recording(page)).toHaveAttribute("src", source!);
    await expect(page.locator(".patient-stage")).toHaveAttribute(
      "data-expanded",
      "false",
    );
    await page.locator(".rehearsal-tools .rehearsal-jump").tap();
    await expect(page.locator(".rehearsal-notes")).toBeFocused();
    await fit(page);
    expect(models).toEqual([]);
    expect(writes).toEqual([]);
  } finally {
    await context.close();
  }
});

test("a phrase stops inside its pause, normal playback takes over, and hiding the prompt hides captions", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { clips, models, writes } = await openBrowser(page);
  await page.goto("/rehearsal");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const toggle = button("Listen by phrase");
  const audio = recording(page);
  const time = () => audio.evaluate((a: HTMLAudioElement) => a.currentTime);
  const caption = page.locator(".phrase-caption [aria-hidden=false]");
  await toggle.press("Enter");
  await expect(caption).toHaveText("Maybe I'm asking too much.");
  await expect(button("Play previous phrase")).toBeDisabled();
  await button("Play next phrase").press("Enter");
  await expect(audio).toHaveJSProperty("paused", false);
  await expect(caption).toContainText("constantly trying");
  await page
    .getByRole("combobox", { name: "Patient playback speed" })
    .selectOption("1.5");
  await paused(page);
  const [firstBreak, secondBreak] = recordedPhrases.violet.en;
  expect(await time()).toBeCloseTo(secondBreak - 0.035, 1);
  await expect(caption).toContainText("constantly trying");
  await button("Play previous phrase").press("Enter");
  await expect(audio).toHaveJSProperty("paused", false);
  await page.locator(".patient-seek").fill((firstBreak - 0.3).toFixed(1));
  await expect.poll(time).toBeGreaterThan(firstBreak + 0.15);
  await expect(caption).toContainText("constantly trying");
  await page.locator(".patient-play").click();
  await paused(page);
  const at = await time();
  await button("Hide prompt").click();
  await expect(toggle).toHaveCount(0);
  await expect(page.locator(".phrase-caption")).toHaveCount(0);
  await expect(page.locator("#rehearsal-line")).toBeHidden();
  await button("Show prompt").click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(caption).toContainText("constantly trying");
  expect(await time()).toBe(at);
  await expectNoSeriousAccessibilityViolations(page);
  await character(page, "kenji").check();
  await expect(page.locator("#rehearsal-line")).toContainText(
    "I wrote the message",
  );
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(caption).toHaveCount(0);
  await paused(page);
  expect(clips).toEqual([
    "/rehearsal/violet-en.mp3",
    "/rehearsal/kenji-en.mp3",
  ]);
  expect(models).toEqual([]);
  expect(writes).toEqual([]);
});

test("Cinema follows a paused phone seek, leaves manual framing available and keeps the shot in view", async ({
  browser,
}) => {
  test.slow();
  const context = await browser.newContext({
    hasTouch: true,
    viewport: { width: 360, height: 716 },
    locale: "fr-FR",
  });
  const page = await context.newPage();
  try {
    const { models, clips, writes } = await openBrowser(page);
    await page.goto("/rehearsal");
    const scene = frame(page);
    const canvas = scene.locator("canvas");
    const voice = recording(page);
    const cinema = page.getByRole("radio", { name: "Cinéma", exact: true });
    await expect(cinema).toBeVisible({ timeout: 24000 });
    await expect(scene).toHaveAttribute("data-framing", "wide");
    await page.getByRole("button", { name: "Écouter phrase par phrase" }).tap();
    await cinema.tap();
    await expect(cinema).toBeChecked();
    await expect(canvas).toHaveAttribute("data-shot", "wide");
    await page.locator(".listening-speed select").selectOption("1.25");
    const seek = async (seconds: number, shot: string) => {
      await voice.evaluate((a: HTMLAudioElement, at) => {
        a.currentTime = at;
      }, seconds);
      await expect(canvas).toHaveAttribute("data-shot", shot);
      await expect(voice).toHaveJSProperty("seeking", false);
      await expect(voice).toHaveJSProperty("playbackRate", 1.25);
      await paused(page);
    };
    const marks = recordedPhrases.violet.fr;
    const middle = Math.ceil(marks[0] + 0.25);
    await seek((marks[0] + marks[1]) / 2, "medium");
    await seek((marks.at(-2)! + marks.at(-1)!) / 2, "close");
    await seek(middle, "medium");
    await page.getByRole("radio", { name: "Gros plan", exact: true }).tap();
    await expect(canvas).toHaveAttribute("data-shot", "close");
    await expect(voice).toHaveJSProperty("currentTime", middle);
    await page.getByRole("radio", { name: "Banc", exact: true }).tap();
    await expect(scene).toHaveAttribute("data-environment", "bench");
    await expect(scene).toBeInViewport({ ratio: 0.95 });
    await expect(voice).toHaveJSProperty("currentTime", middle);
    await cinema.tap();
    await expect(canvas).toHaveAttribute("data-shot", "medium");
    await seek(0, "wide");
    await fit(page);
    expect(clips).toEqual(["/rehearsal/violet-fr.mp3"]);
    expect(models).toEqual(["/avatars/patient-violet.glb"]);
    expect(writes).toEqual([]);
  } finally {
    await context.close();
  }
});

test("the next conversation turn keeps the camera and model and isolates drafts and playback", async ({
  page,
}) => {
  test.slow();
  const { clips, models, writes } = await openBrowser(page);
  await page.addInitScript(() => {
    const make = URL.createObjectURL.bind(URL);
    const drop = URL.revokeObjectURL.bind(URL);
    const audio = new Set<string>();
    URL.createObjectURL = (blob) => {
      const url = make(blob);
      if (blob instanceof Blob && blob.type === "audio/mpeg") {
        audio.add(url);
        document.documentElement.dataset.activeClips = String(audio.size);
      }
      return url;
    };
    URL.revokeObjectURL = (url) => {
      if (audio.delete(url))
        document.documentElement.dataset.activeClips = String(audio.size);
      drop(url);
    };
  });
  await page.goto("/rehearsal");
  const scene = frame(page);
  await expect(scene).toHaveAttribute("data-analysis", "synced", {
    timeout: 24000,
  });
  const shot = scene.locator("canvas");
  await shot.evaluate((el) => {
    el.dataset.saved = "same";
  });
  const option = (name: string) =>
    page.getByRole("radio", { name, exact: true });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const text = page.locator("#rehearsal-line");
  const draft = page.locator(".rehearsal-reply textarea");
  await option("Seated").check();
  await option("Bench").check();
  await expect(scene).toHaveAttribute("data-environment", "bench");
  await draft.fill("Opening response");
  await button("Hide prompt").click();
  await button("Play patient audio").click();
  await expect(recording(page)).toHaveJSProperty("paused", false);
  const opening = await recording(page).elementHandle();
  await option("Opening").press("ArrowRight");
  await expect(option("Follow-up")).toBeChecked();
  await expect(text).toBeHidden();
  await expect(draft).toHaveValue("");
  await expect(shot).toHaveAttribute("data-saved", "same");
  await expect(scene).toHaveAttribute("data-framing", "medium");
  await expect(scene).toHaveAttribute("data-environment", "bench");
  await expect(scene).toHaveAttribute("data-analysis", "synced");
  await paused(page);
  expect(await opening?.evaluate((el) => (el as HTMLAudioElement).paused)).toBe(
    true,
  );
  expect(clips).toEqual([
    "/rehearsal/violet-en.mp3",
    "/rehearsal/violet-en-2.mp3",
  ]);
  await button("Show prompt").click();
  await expect(text).toContainText("Last night, I almost said no");
  await draft.fill("Next response");
  await button("Return to the opening").click();
  await expect(draft).toHaveValue("Opening response");
  await button("Continue with Violet").click();
  await expect(draft).toHaveValue("Next response");
  await expect(
    page.getByRole("heading", { name: "Practice with Violet" }),
  ).toBeFocused();
  await expect(recording(page)).toHaveCount(1);
  await expect(recording(page)).toHaveJSProperty("currentTime", 0);
  expect(clips).toHaveLength(2);
  await expect(page.locator("html")).toHaveAttribute("data-active-clips", "2");
  await page.getByRole("link", { name: "Back to library" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-active-clips", "0");
  expect(models).toEqual(["/avatars/patient-violet.glb"]);
  expect(writes).toEqual([]);
});

test("follow-up text stays usable through a failed clip and a return to the original language", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 668 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { clips, models, writes } = await openBrowser(page);
  await page.route(
    "**/rehearsal/violet-en-2.mp3",
    (route) => route.fulfill({ status: 503 }),
    { times: 1 },
  );
  await page.goto("/rehearsal");
  const field = page.locator(".rehearsal-reply textarea");
  await field.fill("One");
  await page.getByRole("radio", { name: "Follow-up" }).check();
  await expect(page.locator("#rehearsal-line")).toContainText("I saw the look");
  await expect(page.getByRole("button", { name: "Retry audio" })).toBeVisible();
  await expect(recording(page)).toHaveCount(0);
  await field.fill("Follow-up draft");
  await page.getByRole("button", { name: "Retry audio" }).click();
  await paused(page);
  await expect(field).toHaveValue("Follow-up draft");
  await fit(page);
  const changeLanguage = async (value: "en" | "fr") => {
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    await page.getByRole("dialog").getByRole("combobox").selectOption(value);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  };
  await changeLanguage("fr");
  await expect(page.locator("#rehearsal-line")).toContainText("J’en demande");
  await page.getByRole("radio", { name: "Suite", exact: true }).check();
  await expect(page.locator("#rehearsal-line")).toContainText("Hier soir");
  await paused(page);
  await expect(field).toHaveValue("");
  await fit(page);
  expect(clips.at(-1)).toBe("/rehearsal/violet-fr-2.mp3");
  await changeLanguage("en");
  await expect(field).toHaveValue("Follow-up draft");
  await page.getByRole("radio", { name: "Opening" }).check();
  await expect(field).toHaveValue("One");
  await page.reload();
  await expect(field).toHaveValue("");
  await page.getByRole("radio", { name: "Follow-up" }).check();
  await expect(field).toHaveValue("");
  expect(models).toEqual([]);
  expect(writes).toEqual([]);
});
