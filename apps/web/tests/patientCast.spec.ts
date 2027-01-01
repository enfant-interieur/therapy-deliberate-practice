import { test, expect } from "./fixtures";
import { installPractice } from "./patientVoice";

const demo = "/practice/voice-task?session=demo";
const storage = "studio.patient.character.v1";

test("a patient swap retains the camera, colour, draft, renderer and running recording", async ({
  page,
}) => {
  test.setTimeout(75000);
  const requests = await installPractice(page);
  const assets: string[] = [];
  const problems: string[] = [];
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith("/avatars/")) assets.push(path);
  });
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (m) => {
    if (/Shader Error|INVALID_OPERATION/.test(m.text()))
      problems.push(m.text());
  });
  const models = () =>
    assets.filter((x) => x.endsWith(".glb")).map((x) => x.split("/").pop());
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const radio = (name: string) =>
    page.getByRole("radio", { name, exact: true });
  const frame = page.locator(".patient-avatar-frame");
  const canvas = frame.locator("canvas");
  await page.goto(demo);
  await page.getByRole("radio", { name: /^Type/ }).check();
  const draft = page.getByLabel("Written response", { exact: true });
  await draft.fill("A response in progress.");
  expect(assets).toEqual([]);
  await button("Show 3D patient").click();
  await frame.scrollIntoViewIfNeeded();
  await expect(frame).toHaveAttribute("data-avatar-view", "ready", {
    timeout: 20000,
  });
  await expect(frame).toHaveAttribute("data-character", "violet");
  expect(models()).toEqual(["patient-violet.glb"]);
  expect(assets.filter((x) => x.includes("/characters/"))).toHaveLength(6);
  await canvas.evaluate((c) => (c.dataset.original = "yes"));
  await expect(
    page.getByRole("group", { name: "Patient appearance" }).getByRole("radio"),
  ).toHaveCount(6);
  await radio("Dialogue").check();
  await radio("Forest").check();
  await expect(frame).toHaveAttribute("data-framing", "dialogue");
  await expect(frame).toHaveAttribute("data-environment", "grove");
  await button("Switch to audio").click();
  const audio = page.locator("audio[controls]");
  await expect(audio).toHaveJSProperty("paused", false);
  await audio.evaluate((el: HTMLAudioElement) => {
    el.currentTime = 4;
    el.playbackRate = 0.75;
    el.dataset.same = "yes";
  });
  await radio("Violet").press("ArrowRight");
  await expect(frame).toHaveAttribute("data-character", "malik");
  await expect(frame.getByRole("img")).toHaveAccessibleName(
    /Malik · Forest · Dialogue/,
  );
  await expect(audio).toHaveJSProperty("paused", false);
  await expect
    .poll(() => audio.evaluate((el: HTMLAudioElement) => el.currentTime))
    .toBeGreaterThan(4);
  await audio.evaluate((el: HTMLAudioElement) => el.pause());
  const paused = await audio.evaluate((el: HTMLAudioElement) => el.currentTime);
  // An unreachable asset leaves the current patient and preference intact.
  await page.route("**/patient-elise.glb", (r) => r.abort(), { times: 1 });
  await radio("Élise").click();
  await expect(page.getByText("Couldn’t load Élise.")).toBeVisible();
  await expect(radio("Élise")).not.toBeChecked();
  await expect(radio("Malik")).toBeChecked();
  await expect(frame).toHaveAttribute("data-character", "malik");
  expect(await page.evaluate((key) => localStorage.getItem(key), storage)).toBe(
    "malik",
  );
  await page
    .locator(".patient-characters")
    .getByRole("button", { name: "Try again" })
    .click();
  await expect(radio("Élise")).toBeChecked();
  await expect(frame).toHaveAttribute("data-character", "elise");

  // Supersede a delayed model before any bytes are delivered.
  const hold = Promise.withResolvers<void>();
  await page.route(
    "**/patient-kenji.glb",
    async (r) => {
      await hold.promise;
      await r.continue().catch(() => undefined);
    },
    { times: 1 },
  );
  try {
    const started = page.waitForRequest("**/patient-kenji.glb");
    await radio("Kenji").check();
    await started;
    await expect(frame).toHaveAttribute("data-character", "elise");
    await radio("Nadia").check();
    await expect(frame).toHaveAttribute("data-character", "nadia");
  } finally {
    hold.resolve();
  }
  await radio("Rafael").check();
  await expect(frame).toHaveAttribute("data-character", "rafael");
  await expect(frame).toHaveAttribute("data-framing", "dialogue");
  await expect(page.locator(".studio-shell")).toHaveAttribute(
    "data-scene",
    "grove",
  );
  await expect(canvas).toHaveAttribute("data-original", "yes");
  await expect(audio).toHaveAttribute("data-same", "yes");
  await expect(audio).toHaveJSProperty("playbackRate", 0.75);
  await expect(audio).toHaveJSProperty("currentTime", paused);
  expect(requests.downloads).toBe(1);
  await expect(draft).toHaveValue("A response in progress.");
  await button("Hide 3D patient").click();
  await button("Show 3D patient").click();
  await frame.scrollIntoViewIfNeeded();
  await expect(frame).toHaveAttribute("data-avatar-view", "ready", {
    timeout: 18000,
  });
  await expect(radio("Rafael")).toBeChecked();
  expect(models().at(-1)).toBe("patient-rafael.glb");
  expect(problems).toEqual([]);
});

test("reduced motion retains a matching still, recovers from a failed change and avoids 3D data", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 805 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript((key) => {
    localStorage.setItem("i18nextLng", "fr");
    localStorage.setItem(key, "../../unexpected");
  }, storage);
  const requests = await installPractice(page);
  await page.goto(demo);
  const frame = page.locator(".patient-avatar-frame"),
    still = frame.locator(".patient-still img");
  const radio = (name: string) =>
    page.getByRole("radio", { name, exact: true });
  await page
    .getByRole("button", { name: "Afficher le personnage en 3D" })
    .click();
  await expect(frame).toHaveAttribute("data-avatar-view", "portrait");
  await expect(still).toHaveAttribute(
    "src",
    "/avatars/scenes/office-still.webp",
  );
  await expect(radio("Violet")).toBeChecked();
  await radio("Élise").check();
  await expect(still).toHaveAttribute(
    "src",
    "/avatars/scenes/elise-office-still.webp",
  );
  await radio("Chamane").check();
  await expect(still).toHaveAttribute(
    "src",
    "/avatars/scenes/elise-ritual-still.webp",
  );
  await page.route("**/kenji-ritual-still.webp", (route) => route.abort(), {
    times: 1,
  });
  await radio("Kenji").click();
  await expect(page.getByText("Impossible d’afficher Kenji.")).toBeVisible();
  await expect(radio("Kenji")).not.toBeChecked();
  await expect(radio("Élise")).toBeChecked();
  await expect(frame).toHaveAttribute("data-character", "elise");
  await expect(still).toHaveAttribute(
    "src",
    "/avatars/scenes/elise-ritual-still.webp",
  );
  await page
    .locator(".patient-characters")
    .getByRole("button", { name: "Réessayer" })
    .press("Enter");
  await expect(radio("Kenji")).toBeChecked();
  await expect(frame).toHaveAttribute("data-character", "kenji");
  await expect(still).toHaveAttribute(
    "src",
    "/avatars/scenes/kenji-ritual-still.webp",
  );
  await expect(frame.getByRole("img")).toHaveAccessibleName(
    /Kenji · Chamane · Plein pied/,
  );
  await expect(page.locator("canvas")).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), storage)).toBe(
    "kenji",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  expect(requests).toEqual({ renderer: 0, preparation: 0, downloads: 0 });
});

test("a failed model uses the chosen person's still and retries the same character", async ({
  page,
}) => {
  await page.addInitScript(
    (key) => localStorage.setItem(key, "nadia"),
    storage,
  );
  await installPractice(page);
  await page.route(
    "**/patient-nadia.glb",
    (r) => r.fulfill({ status: 200, body: "bad data" }),
    { times: 1 },
  );
  await page.goto(demo);
  await page.getByRole("button", { name: "Show 3D patient" }).click();
  const frame = page.locator(".patient-avatar-frame");
  await expect(frame).toHaveAttribute("data-avatar-view", "unavailable");
  await expect(frame.locator(".patient-still img")).toHaveAttribute(
    "src",
    "/avatars/scenes/nadia-office-still.webp",
  );
  await page.getByRole("radio", { name: "Malik" }).check();
  await expect(frame.locator(".patient-still img")).toHaveAttribute(
    "src",
    "/avatars/scenes/malik-office-still.webp",
  );
  await page.getByRole("button", { name: "Retry 3D" }).click();
  await frame.scrollIntoViewIfNeeded();
  await expect(frame).toHaveAttribute("data-avatar-view", "ready", {
    timeout: 18000,
  });
  await expect(frame).toHaveAttribute("data-character", "malik");
  await expect(frame.locator("canvas")).toBeVisible();
});
