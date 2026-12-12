import type { Page } from "@playwright/test";
import { expect, fulfillJson, test } from "./fixtures";

const task = {
  id: "voice-task",
  title: "Empathic reflection",
  description: "Reflect the concern.",
  language: "en",
  base_difficulty: 2,
  tags: [],
  criteria: [],
};
const item = {
  session_item_id: "first",
  task_id: task.id,
  example_id: "prompt",
  target_difficulty: 2,
  patient_text: "I worry I am asking too much.",
};
const clip = {
  statement_id: "prompt",
  cache_key: "voice",
  status: "ready",
  audio_url: "/api/v1/tts/voice",
};

function testAudio() {
  const rate = 16000;
  const size = 20 * rate * 2;
  const wav = Buffer.alloc(size + 44);
  wav.write("RIFF");
  wav.writeUInt32LE(size + 36, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(size, 40);
  for (let i = 0; i < rate; i++)
    wav.writeInt16LE(Math.round(9000 * Math.sin(i / 12)), 44 + i * 2);
  return wav;
}

async function installPractice(page: Page) {
  const requests = { renderer: 0, preparation: 0, downloads: 0 };
  page.on("request", (request) => {
    if (/patientScene|\.glb(?:\?|$)/.test(request.url())) requests.renderer++;
    if (request.url().includes("/patient-audio/prefetch"))
      requests.preparation++;
  });
  await page.route("**/api/v1/tasks/voice-task*", (r) => fulfillJson(r, task));
  await page.route("**/api/v1/sessions?*", (r) =>
    fulfillJson(r, [
      {
        id: "demo",
        source_task_id: task.id,
        mode: "single_task",
        created_at: 1,
        ended_at: null,
        item_count: 1,
        completed_count: 0,
        items: [item],
      },
    ]),
  );
  await page.route("**/api/v1/sessions/demo/attempts", (r) =>
    fulfillJson(r, []),
  );
  await page.route("**/api/v1/practice/patient-audio/prefetch", (r) =>
    fulfillJson(r, clip),
  );
  await page.route("**/api/v1/practice/patient-audio/prefetch-batch", (r) =>
    fulfillJson(r, { items: [clip], ready_count: 1, total_count: 1 }),
  );
  await page.route("**/api/v1/tts/voice", (r) => {
    requests.downloads++;
    return r.fulfill({ contentType: "audio/wav", body: testAudio() });
  });
  return requests;
}

for (const width of [360, 768, 1280]) {
  test(
    "one patient player keeps the draft and follows keyboard playback at " +
      width,
    async ({ page }) => {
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
      await button(fr ? "Afficher la patiente en 3D" : "Show 3D patient").press(
        "Enter",
      );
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
      const play = button(fr ? "Écouter la patiente" : "Play patient audio");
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
        element.addEventListener(
          "playing",
          () => {
            element.dataset.replayedAt = String(element.currentTime);
          },
          { once: true },
        );
      });
      await expect(native).toHaveJSProperty("paused", true);
      await expect(native).toHaveJSProperty("currentTime", 5);
      await button(
        fr ? "Réécouter depuis le début" : "Replay from the start",
      ).click();
      await expect(native).toHaveJSProperty("paused", false);
      await expect
        .poll(async () =>
          Number((await native.getAttribute("data-replayed-at")) ?? NaN),
        )
        .toBeLessThan(0.5);
      await pause.click();
      await button(
        fr ? "Afficher le texte de la patiente" : "Show patient text",
      ).click();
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

test("cache failure keeps direct sound and the existing autoplay preference", async ({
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
