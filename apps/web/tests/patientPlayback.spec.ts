import type { Locator } from "@playwright/test";
import { expect, fulfillJson, test } from "./fixtures";
import { exerciseSceneRecovery } from "./patientRecovery";
import { clip, item, installPractice, testAudio } from "./patientVoice";

// Read the media clock as the button activation bubbles past React. Queued
// media events can arrive several frames later on a software renderer.
async function checkSeek(audio: Locator, button: Locator, target: number) {
  await expect(audio).toHaveJSProperty("seeking", false);
  await audio.evaluate((player: HTMLAudioElement) => {
    delete player.dataset.seekTarget;
    document.addEventListener(
      "click",
      () => {
        if (player.seeking)
          player.dataset.seekTarget = String(player.currentTime);
      },
      { once: true },
    );
  });
  await button.press("Enter");
  await expect(audio).toHaveJSProperty("paused", false);
  const atClick = Number((await audio.getAttribute("data-seek-target")) ?? NaN);
  expect(atClick).toBeCloseTo(target, 2);
  await expect(audio).toHaveJSProperty("seeking", false);
  await expect
    .poll(() => audio.evaluate((el: HTMLAudioElement) => el.currentTime))
    .toBeGreaterThan(target);
}

for (const width of [360, 768, 1280]) {
  test(
    "one patient player keeps the draft and follows keyboard playback at " +
      width,
    async ({ page }) => {
      if (width === 1280) test.slow();
      const fr = width === 768;
      await page.setViewportSize({ width, height: 860 });
      if (fr)
        await page.addInitScript(() =>
          localStorage.setItem("i18nextLng", "fr"),
        );
      if (width === 360) await page.emulateMedia({ reducedMotion: "reduce" });
      if (fr)
        await page.route("**/avatars/patient-violet.glb", (r) => r.abort());
      const requests = await installPractice(page);
      const button = (name: string) =>
        page.getByRole("button", { name, exact: true });
      await page.goto("/practice/voice-task?session=demo");
      await page.getByRole("radio", { name: fr ? /^Écrire/ : /^Type/ }).check();
      const draft = page.getByLabel(
        fr ? "Réponse écrite" : "Written response",
        { exact: true },
      );
      await draft.fill("A draft to keep.");
      expect(requests.renderer).toBe(0);
      await button(
        fr ? "Afficher le personnage en 3D" : "Show 3D patient",
      ).press("Enter");
      const frame = page.locator(".patient-avatar-frame");
      await frame.scrollIntoViewIfNeeded();
      await expect(frame).toHaveAttribute(
        "data-avatar-view",
        width === 360 ? "portrait" : fr ? "unavailable" : /ready|unavailable/,
        { timeout: 15000 },
      );
      if (width === 360) expect(requests.renderer).toBe(0);
      expect(requests.preparation).toBe(0);
      await expect(
        page.getByText(item.patient_text, { exact: true }),
      ).toBeVisible();
      await button(fr ? "Passer à l’audio" : "Switch to audio").press("Enter");
      const native = page.locator("audio[controls]");
      await expect(native).toHaveCount(1);
      await expect(native).toHaveAttribute("src", /^blob:/);
      const pause = button(
        fr ? "Mettre l’audio en pause" : "Pause patient audio",
      );
      const play = button(fr ? "Écouter la réplique" : "Play patient audio");
      await pause.press("Enter");
      await expect(play).toBeVisible();
      await expect(native).toHaveJSProperty("paused", true);
      const slider = page.getByRole("slider", {
        name: fr ? "Position de lecture de la voix" : "Patient audio position",
      });
      await expect(slider).toBeEnabled();
      await slider.press("End");
      await slider.press("Home");
      await slider.press("ArrowRight");
      await expect
        .poll(() =>
          native.evaluate((element: HTMLAudioElement) => element.currentTime),
        )
        .toBeCloseTo(0.1, 1);
      await play.press("Space");
      await expect(native).toHaveJSProperty("paused", false);
      await native.evaluate(async (element: HTMLAudioElement) => {
        // The paused property changes synchronously. The earlier play event
        // may still be queued, so drain it before observing the actual replay.
        const once = (event: string) =>
          new Promise<void>((resolve) =>
            element.addEventListener(event, () => resolve(), { once: true }),
          );
        const paused = once("pause");
        element.pause();
        await paused;
        const positioned = once("seeked");
        element.currentTime = 5;
        await positioned;
      });
      await expect(native).toHaveJSProperty("paused", true);
      await expect(native).toHaveJSProperty("currentTime", 5);
      await checkSeek(
        native,
        button(fr ? "Réécouter depuis le début" : "Replay from the start"),
        0,
      );
      await pause.press("Enter");
      await expect(native).toHaveJSProperty("paused", true);
      const speed = page.getByRole("combobox", {
        name: fr ? "Vitesse de lecture de la voix" : "Patient playback speed",
      });
      await speed.selectOption("0.75");
      await expect(native).toHaveJSProperty("playbackRate", 0.75);
      await native.evaluate((el: HTMLAudioElement) => {
        el.playbackRate = 1.25;
        el.currentTime = 10;
      });
      await expect(speed).toHaveValue("1.25");
      await expect(native).toHaveJSProperty("currentTime", 10);
      await checkSeek(
        native,
        button(
          fr
            ? "Reculer de cinq secondes et écouter"
            : "Go back five seconds and play",
        ),
        5,
      );
      await pause.press("Enter");
      await expect(native).toHaveJSProperty("paused", true);
      const time = await native.evaluate(
        (el: HTMLAudioElement) => el.currentTime,
      );
      expect(time).toBeGreaterThanOrEqual(5);
      await expect(
        button(fr ? "Écouter par extraits" : "Listen in parts"),
      ).toHaveCount(0);
      await button(fr ? "Afficher la réplique" : "Show patient text").click();
      await expect(
        page.getByText(item.patient_text, { exact: true }),
      ).toBeVisible();
      if ((await frame.getAttribute("data-avatar-view")) === "ready")
        await expect(page.locator(".patient-wave span")).toHaveCount(52);
      await expect(draft).toHaveValue("A draft to keep.");
      expect(requests.downloads).toBe(1);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      ).toBe(true);
      await button(fr ? "Revenir au texte" : "Back to text").click();
      await expect(native).toHaveCount(0);
      await expect(draft).toHaveValue("A draft to keep.");
    },
  );
}

test("audio preparation never blocks a return to text or starts a second player", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await installPractice(page);
  let finish!: () => void;
  const hold = new Promise<void>((resolve) => {
    finish = resolve;
  });
  await page.route(
    "**/api/v1/practice/patient-audio/prefetch*",
    async (route) => {
      await hold;
      await route.abort().catch(() => undefined);
    },
  );
  await page.goto("/practice/voice-task?session=demo");
  await page
    .getByRole("button", { name: "Show 3D patient", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Switch to audio", exact: true })
    .click();
  await expect(page.getByText("Preparing the patient’s voice…")).toBeVisible();
  await expect(page.locator("audio")).toHaveCount(0);
  try {
    await page
      .getByRole("button", { name: "Back to text", exact: true })
      .click();
    await expect(
      page.getByText(item.patient_text, { exact: true }),
    ).toBeVisible();
  } finally {
    finish();
  }
});

test("a failed in-memory download keeps direct sound and the existing autoplay preference", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await installPractice(page);
  await page.addInitScript(() =>
    Object.defineProperty(window, "caches", {
      value: {
        open: async () => {
          throw new Error("test cache unavailable");
        },
      },
    }),
  );
  // A storage exception alone can now use the in-memory copy. Fail the
  // fetch as well to exercise the native player's direct URL fallback.
  await page.route("**/api/v1/tts/voice", (route) =>
    route.request().resourceType() === "fetch"
      ? route.abort()
      : route.fallback(),
  );
  await page.goto("/practice/voice-task?session=demo");
  await page.getByRole("button", { name: "Audio", exact: true }).click();
  await page.getByLabel("Auto-play patient audio").uncheck();
  await page.getByRole("button", { name: "Text", exact: true }).click();
  await page
    .getByRole("button", { name: "Show 3D patient", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Switch to audio", exact: true })
    .click();
  const media = page.locator("audio[controls]");
  await expect(media).toHaveAttribute("src", clip.audio_url);
  await expect(media).toHaveJSProperty("paused", true);
  await page
    .getByRole("button", { name: "Play patient audio", exact: true })
    .click();
  await expect(media).toHaveJSProperty("paused", false);
  await page
    .getByRole("button", { name: "Pause patient audio", exact: true })
    .click();
  await expect(media).toHaveAttribute("src", clip.audio_url);
  await expect(media).toHaveJSProperty("paused", true);
});

test("a late bank download respects direct playback, then restores autoplay on the next audio visit", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await installPractice(page);
  let release!: () => void;
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  let bankDownloads = 0;
  await page.route("**/api/v1/tts/voice", async (route) => {
    if (route.request().resourceType() === "fetch") {
      bankDownloads++;
      await hold;
    }
    await route.fulfill({ contentType: "audio/wav", body: testAudio() });
  });
  await page.addInitScript(() => {
    const create = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (data) => {
      const url = create(data);
      if (data instanceof Blob && data.type === "audio/wav")
        performance.mark("test-prompt-available");
      return url;
    };
  });
  await page.goto("/practice/voice-task?session=demo");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Show 3D patient").click();
  await button("Switch to audio").click();
  const native = page.locator("audio[controls]");
  const position = () =>
    native.evaluate((element: HTMLAudioElement) => element.currentTime);
  let pausedAt: number;
  try {
    await expect(native).toHaveAttribute("src", clip.audio_url, {
      timeout: 12000,
    });
    await button("Play patient audio").click();
    await expect(native).toHaveJSProperty("paused", false);
    await expect.poll(position).toBeGreaterThan(0.25);
    await button("Pause patient audio").click();
    await expect(native).toHaveJSProperty("paused", true);
    pausedAt = await position();
  } finally {
    release();
  }
  await page.waitForFunction(
    () => performance.getEntriesByName("test-prompt-available").length > 0,
  );
  await expect(native).toHaveAttribute("src", clip.audio_url);
  await expect(native).toHaveJSProperty("paused", true);
  await expect(native).toHaveJSProperty("currentTime", pausedAt);
  await button("Back to text").click();
  await expect(native).toHaveCount(0);
  await button("Switch to audio").click();
  await expect(native).toHaveAttribute("src", /^blob:/);
  await expect(native).toHaveJSProperty("paused", false);
  expect(bankDownloads).toBe(1);
});

test("retrying feedback after changing playback keeps the original attempt mode and patient cue", async ({
  page,
}) => {
  await installPractice(page);
  const bodies: Array<Record<string, unknown>> = [];
  const text = "I hear how much this matters to you.";
  await page.route("**/api/v1/practice/run", (r) => {
    bodies.push(r.request().postDataJSON());
    return fulfillJson(r, {
      attemptId: "voice-before-text",
      requestId: "feedback",
      score_trust: "cloud_trusted",
      transcript: { text },
      errors: [{ stage: "scoring", message: "Interrupted feedback." }],
    });
  });
  await page.goto("/practice/voice-task?session=demo");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Audio").click();
  const player = page.locator("audio[controls]");
  await expect(player).toHaveAttribute("src", /^blob:/);
  await player.evaluate((audio: HTMLAudioElement) => audio.pause());
  await page.getByRole("radio", { name: /^Type/ }).check();
  await page.getByLabel("Written response", { exact: true }).fill(text);
  await button("Evaluate written response").click();
  await expect(button("Retry feedback")).toBeVisible();
  await button("Text").click();
  await expect(player).toHaveCount(0);
  await button("Retry feedback").click();
  await expect.poll(() => bodies.length).toBe(2);
  expect(bodies[0]).toMatchObject({
    practice_mode: "real_time",
    turn_context: {
      patient_cache_key: clip.cache_key,
      patient_statement_id: item.example_id,
    },
  });
  expect(bodies[1]).toEqual({ ...bodies[0], attempt_id: "voice-before-text" });
});

test("denied storage keeps one in-memory cue and never overrides disabled autoplay", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const requests = await installPractice(page);
  await page.addInitScript(() =>
    Object.defineProperty(window, "caches", {
      get() {
        throw new DOMException("Storage blocked", "SecurityError");
      },
    }),
  );
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/practice/voice-task?session=demo");
  await button("Audio").click();
  const media = page.locator("audio[controls]");
  await expect(media).toHaveAttribute("src", /^blob:/);
  const original = await media.getAttribute("src");
  await page.getByLabel("Auto-play patient audio").uncheck();
  await button("Text").click();
  await button("Show 3D patient").click();
  await button("Switch to audio").click();
  await expect(media).toHaveAttribute("src", original!);
  await expect(media).toHaveJSProperty("readyState", 4);
  await expect(media).toHaveJSProperty("paused", true);
  await button("Play patient audio").press("Space");
  await expect(media).toHaveJSProperty("paused", false);
  await button("Pause patient audio").click();
  expect(requests.downloads).toBe(1);
});

test("the whole line plays through both pauses at a changed speed when storage is full", async ({
  page,
}) => {
  // This plays a real clip through both silences while WebGL is animating.
  test.slow();
  await page.setViewportSize({ width: 768, height: 960 });
  await page.addInitScript(() => {
    localStorage.setItem("i18nextLng", "fr");
    Object.defineProperty(window, "caches", {
      value: {
        open: async () => ({
          match: async () => undefined,
          put: async () => {
            throw new DOMException("Full", "QuotaExceededError");
          },
        }),
      },
    });
  });
  await installPractice(page);
  let downloads = 0;
  await page.route("**/api/v1/tts/voice", (route) => {
    downloads++;
    const data = testAudio();
    const tone = data.subarray(44, 44 + 32000);
    tone.copy(data, 44 + 2 * 32000);
    tone.copy(data, 44 + 4 * 32000);
    return route.fulfill({ contentType: "audio/wav", body: data });
  });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/practice/voice-task?session=demo");
  await button("Afficher le personnage en 3D").press("Enter");
  const frame = page.locator(".patient-avatar-frame");
  await frame.scrollIntoViewIfNeeded();
  await expect(frame).toHaveAttribute("data-avatar-view", /ready|unavailable/, {
    timeout: 15000,
  });
  await button("Passer à l’audio").press("Enter");
  const media = page.locator("audio[controls]");
  await expect(media).toHaveAttribute("src", /^blob:/);
  await expect(media).toHaveJSProperty("paused", false);
  await button("Mettre l’audio en pause").press("Enter");
  // The click updates paused synchronously, but its pause event is queued.
  // Wait for the control to process it before monitoring the next playback.
  await expect(button("Écouter la réplique")).toBeVisible();
  await expect(media).toHaveJSProperty("paused", true);
  await page
    .getByRole("combobox", { name: "Vitesse de lecture de la voix" })
    .selectOption("1.25");
  await expect(media).toHaveJSProperty("playbackRate", 1.25);
  await expect(button("Écouter par extraits")).toHaveCount(0);
  const time = () => media.evaluate((a: HTMLAudioElement) => a.currentTime);
  await media.evaluate(async (audio: HTMLAudioElement) => {
    const positioned = new Promise<void>((resolve) =>
      audio.addEventListener("seeked", () => resolve(), { once: true }),
    );
    audio.currentTime = 0.75;
    await positioned;
    audio.addEventListener("pause", () => {
      audio.dataset.stopped = "yes";
    });
    // Issue the native seek as soon as playback crosses both silences.
    // Between separate driver calls the entire 20 s clip can finish on a
    // loaded software renderer. Check continuity against the media clock.
    function afterPauses() {
      if (audio.currentTime <= 4.1 || audio.paused || audio.ended) return;
      audio.removeEventListener("timeupdate", afterPauses);
      audio.dataset.continuous = String(audio.currentTime);
      audio.currentTime = 6;
    }
    audio.addEventListener("timeupdate", afterPauses);
  });
  await button("Écouter la réplique").press("Space");
  await expect
    .poll(async () => Number(await media.getAttribute("data-continuous")), {
      timeout: 9000,
    })
    .toBeGreaterThan(4.1);
  await expect.poll(time).toBeGreaterThan(6.1);
  await expect(media).toHaveJSProperty("paused", false);
  await expect(media).not.toHaveAttribute("data-stopped", "yes");
  await expect(button("Écouter par extraits")).toHaveCount(0);
  await expect(
    page.locator(".listening-sections, .listening-range"),
  ).toHaveCount(0);
  await checkSeek(media, button("Réécouter depuis le début"), 0);
  await button("Mettre l’audio en pause").press("Enter");
  await expect(media).toHaveJSProperty("paused", true);
  expect(downloads).toBe(1);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
});

test("the scene picker keeps one speaker and one player while applying the chosen palette", async ({
  page,
}) => {
  // Six full scene loads plus a second WebGL context after reload. Retain
  // per-interaction and scene readiness limits on software-rendered CI hosts.
  test.slow();
  const requests = await installPractice(page);
  const scenes: string[] = [];
  let models = 0;
  page.on("request", (req) => {
    if (req.url().includes("/avatars/scenes/")) scenes.push(req.url());
    if (req.url().includes("patient-violet.glb")) models++;
  });
  await page.goto("/practice/voice-task?session=demo");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const frame = page.locator(".patient-avatar-frame");
  const shell = page.locator(".studio-shell");
  const canvas = frame.locator("canvas");
  const open = button("Show 3D patient");
  await expect(open).toBeVisible();
  expect(scenes).toHaveLength(0);
  await open.click();
  await frame.scrollIntoViewIfNeeded();
  await expect(frame).toHaveAttribute("data-environment", "office");
  await expect(frame).toHaveAttribute("data-avatar-view", "ready", {
    timeout: 17000,
  });
  await expect(shell).toHaveAttribute("data-scene", "office");
  expect(
    scenes
      .filter((url) => !url.endsWith("-small.webp"))
      .map((url) => new URL(url).pathname)
      .sort(),
  ).toEqual([
    "/avatars/scenes/office-seat.webp",
    "/avatars/scenes/office.webp",
  ]);
  await canvas.evaluate((el) => {
    el.dataset.identity = "same";
  });
  await button("Switch to audio").click();
  const native = page.locator("audio");
  await button("Pause patient audio").click();
  await native.evaluate((a: HTMLAudioElement) => {
    a.currentTime = 4;
    a.playbackRate = 0.75;
  });
  const camera = page.getByRole("group", { name: "Camera", exact: true });
  await camera.getByRole("radio", { name: "Full body" }).press("ArrowRight");
  await expect(frame).toHaveAttribute("data-framing", "medium");
  await camera.getByRole("radio", { name: "Seated" }).press("ArrowRight");
  await expect(frame).toHaveAttribute("data-framing", "close");
  const shade = () =>
    shell.evaluate((el) => getComputedStyle(el).backgroundColor);
  const initial = await shade();
  await page.getByRole("radio", { name: "Office" }).press("ArrowRight");
  await expect(frame).toHaveAttribute("data-environment", "grove");
  await expect(shell).toHaveAttribute("data-scene", "grove");
  expect(await shade()).not.toBe(initial);
  for (const [place, id] of [
    ["Shaman", "ritual"],
    ["Bench", "bench"],
    ["Oak", "oak"],
    ["Meadow", "meadow"],
  ]) {
    await page.getByRole("radio", { name: place, exact: true }).check();
    await expect(frame).toHaveAttribute("data-environment", id);
    await expect(shell).toHaveAttribute("data-scene", id);
  }
  await expect(frame).toHaveAttribute("data-framing", "close");
  await expect(canvas).toHaveAttribute("data-identity", "same");
  await expect(native).toHaveJSProperty("currentTime", 4);
  await expect(native).toHaveJSProperty("playbackRate", 0.75);
  await expect(native).toHaveJSProperty("paused", true);
  expect(requests.downloads).toBe(1);
  expect(models).toBe(1);
  const match = page.getByRole("checkbox", {
    name: "Match site colors to the setting",
  });
  await match.uncheck();
  await expect(shell).not.toHaveAttribute("data-scene");
  await expect(frame).toHaveAttribute("data-environment", "meadow");
  await button("Hide 3D patient").click();
  await page.reload();
  await expect(open).toBeVisible();
  await expect(frame).toHaveCount(0);
  expect(models).toBe(1);
  await open.click();
  await expect(frame).toHaveAttribute("data-environment", "meadow");
  await expect(match).not.toBeChecked();
  await match.check();
  await expect(shell).toHaveAttribute("data-scene", "meadow");
});

test("reduced motion stills support a failed change, retry and a superseded room at 360px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 770 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const requests = await installPractice(page);
  let failures = 0;
  await page.route("**/scenes/bench-still.webp", (r) =>
    failures++ === 0 ? r.abort() : r.fallback(),
  );
  let resume!: () => void;
  const pending = new Promise<void>((resolve) => {
    resume = resolve;
  });
  await page.route("**/scenes/oak-still.webp", async (r) => {
    await pending;
    await r.fallback().catch(() => undefined);
  });
  await page.goto("/practice/voice-task?session=demo");
  await page.getByRole("button", { name: "Show 3D patient" }).click();
  const frame = page.locator(".patient-avatar-frame");
  await expect(frame).toHaveAttribute("data-avatar-view", "portrait");
  await expect(frame).toHaveAttribute("data-environment", "office");
  await page.getByRole("radio", { name: "Bench" }).click();
  await expect(page.getByText("Couldn’t open “Bench”.")).toBeVisible();
  await expect(frame).toHaveAttribute("data-environment", "office");
  await page
    .locator(".patient-scenes")
    .getByRole("button", { name: "Try again" })
    .click();
  await expect(frame).toHaveAttribute("data-environment", "bench");
  try {
    await page.getByRole("radio", { name: "Oak" }).check();
    await page.getByRole("radio", { name: "Forest" }).check();
    await expect(frame).toHaveAttribute("data-environment", "grove");
  } finally {
    resume();
  }
  await expect(page.getByRole("radio", { name: "Forest" })).toBeChecked();
  expect(requests.renderer).toBe(0);
  await expect(frame.locator("canvas")).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  await expect(page.locator(".studio-shell")).toHaveAttribute(
    "data-scene",
    "grove",
  );
});

test("a failed model can be retried without losing the active environment", async ({
  page,
}) => {
  await installPractice(page);
  let count = 0;
  await page.route("**/patient-violet.glb", (route) =>
    ++count === 1 ? route.abort() : route.fallback(),
  );
  await page.goto("/practice/voice-task?session=demo");
  await page.getByRole("button", { name: "Show 3D patient" }).click();
  const frame = page.locator(".patient-avatar-frame");
  await expect(frame).toHaveAttribute("data-avatar-view", "unavailable");
  await page.getByRole("radio", { name: "Forest" }).check();
  await expect(frame).toHaveAttribute("data-environment", "grove");
  await page.getByRole("button", { name: "Retry 3D" }).click();
  await expect.poll(() => count).toBe(2);
  await expect(frame).toHaveAttribute("data-environment", "grove");
  await expect(
    page.getByText(item.patient_text, { exact: true }),
  ).toBeVisible();
});

test("the 3D view recovers its camera and paused player after a lost graphics context", async ({
  page,
}) => {
  test.slow();
  const requests = await installPractice(page);
  await page.addInitScript(() => {
    const decode = OfflineAudioContext.prototype.decodeAudioData;
    OfflineAudioContext.prototype.decodeAudioData = function (...args) {
      const state = document.documentElement.dataset;
      state.analysisCount = String(Number(state.analysisCount ?? 0) + 1);
      return decode.apply(this, args);
    };
  });
  await page.goto("/practice/voice-task?session=demo");
  await page.getByRole("radio", { name: /^Type/ }).check();
  const draft = page.getByLabel("Written response", { exact: true });
  await draft.fill("Keep my response.");
  await page.getByRole("button", { name: "Show 3D patient" }).click();
  const frame = page.locator(".patient-avatar-frame");
  await frame.scrollIntoViewIfNeeded();
  await expect(frame).toHaveAttribute("data-avatar-view", "ready", {
    timeout: 18000,
  });
  await page.getByRole("button", { name: "Switch to audio" }).click();
  await page.getByRole("button", { name: "Pause patient audio" }).click();
  await page.locator("audio[controls]").evaluate((el: HTMLAudioElement) => {
    el.currentTime = 3;
    el.playbackRate = 1.25;
  });
  await expect(frame).toHaveAttribute("data-analysis", "synced");
  await exerciseSceneRecovery(page);
  await expect(page.locator("html")).toHaveAttribute(
    "data-analysis-count",
    "1",
  );
  await expect(draft).toHaveValue("Keep my response.");
  expect(requests.downloads).toBe(1);
});

test("phrase replay respects the hidden patient text and uses the existing exercise recording", async ({
  page,
}) => {
  test.slow();
  const audio = testAudio().subarray(0, 44 + 3 * 32000);
  audio.copy(audio, 44 + 2 * 32000, 44, 44 + 32000);
  audio.writeUInt32LE(audio.length - 8, 4);
  audio.writeUInt32LE(audio.length - 44, 40);
  const requests = await installPractice(page, {
    audio,
    text: "I feel lonely. I miss my dog.",
  });
  await page.goto("/practice/voice-task?session=demo");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Audio").press("Enter");
  await page.getByLabel("Auto-play patient audio").uncheck();
  await button("Text").press("Enter");
  await button("Show 3D patient").press("Enter");
  await expect(page.locator(".patient-avatar-frame")).toHaveAttribute(
    "data-avatar-view",
    "ready",
    { timeout: 15000 },
  );
  await button("Switch to audio").press("Enter");
  const media = page.locator("audio[controls]");
  await expect(page.locator(".patient-avatar-frame")).toHaveAttribute(
    "data-analysis",
    "synced",
  );
  await expect(media).toHaveJSProperty("paused", true);
  const toggle = button("Listen by phrase");
  await expect(toggle).toHaveCount(0);
  await button("Show patient text").press("Enter");
  await toggle.press("Enter");
  await expect(page.locator(".patient-phrases")).toContainText(
    "Timing is estimated",
  );
  // The short clip can finish between two Playwright polls while the GPU is
  // busy. Observe the native transition and keep checking the exact stop.
  await media.evaluate((audio: HTMLAudioElement) => {
    audio.addEventListener(
      "playing",
      () => {
        audio.dataset.phrasePlayed = String(!audio.paused);
      },
      { once: true },
    );
  });
  await page.locator(".phrase-line").press("Enter");
  await expect(media).toHaveAttribute("data-phrase-played", "true");
  await expect(media).toHaveJSProperty("paused", true);
  expect(
    await media.evaluate((a: HTMLAudioElement) => a.currentTime),
  ).toBeCloseTo(1.465, 1);
  await expect(page.locator(".phrase-caption [aria-hidden=false]")).toHaveText(
    "I feel lonely.",
  );
  await button("Hide patient text").press("Enter");
  await expect(toggle).toHaveCount(0);
  await expect(page.locator(".phrase-caption")).toHaveCount(0);
  await expect(page.locator("audio")).toHaveCount(1);
  expect(requests.downloads).toBe(1);
});
