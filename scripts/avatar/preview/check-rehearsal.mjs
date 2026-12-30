// Verify the self-contained file without a server, login or network.
import { chromium, webkit, devices, expect as check } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const [folder, profile] = process.argv.slice(2);
if (!folder)
  throw new Error(
    "Provide the directory containing Therapy-Studio-Rehearsal.html",
  );
const source = pathToFileURL(
  resolve(folder, "Therapy-Studio-Rehearsal.html"),
).href;
const expect = check.configure({ timeout: 20000 });
const profiles = [
  [
    "desktop",
    chromium,
    { viewport: { width: 1440, height: 1080 }, locale: "en-US" },
  ],
  ["phone", webkit, { ...devices["iPhone 15 Pro"], locale: "fr-FR" }],
  [
    "still",
    chromium,
    {
      viewport: { width: 320, height: 760 },
      hasTouch: true,
      locale: "fr-CA",
      reducedMotion: "reduce",
    },
  ],
];
for (const [name, engine, options] of profiles) {
  if (profile && profile !== name) continue;
  const browser = await engine.launch(
    engine === chromium && process.env.AVATAR_METAL === "1"
      ? { args: ["--use-gl=angle", "--use-angle=metal"] }
      : {},
  );
  const page = await browser.newPage({
    ...options,
    serviceWorkers: "block",
    offline: engine !== webkit,
  });
  // Playwright WebKit blocks file: and blob: with the offline flag.
  // Deny HTTP(S) throughout and fail on any attempt to leave the file.
  await page.route(/^https?:/i, (route) => route.abort());
  const activate = (element) =>
    options.hasTouch ? element.tap() : element.click();
  const problems = [];
  page.on("request", (request) => {
    const url = request.url();
    if (!url.startsWith("blob:") && !url.startsWith("data:") && url !== source)
      problems.push("Unexpected request using " + new URL(url).protocol);
  });
  page.on("pageerror", (error) => problems.push(error.message.slice(0, 140)));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text().slice(0, 155));
  });
  try {
    await page.goto(source);
    await expect(page.locator("h1")).toContainText("Violet");
    const frame = page.locator(".patient-avatar-frame");
    const audio = page.locator(".rehearsal audio");
    const draft = page.locator(".rehearsal-reply textarea");
    const language = page.locator(".offline-header button");
    const still = name === "still";
    await expect(frame).toHaveAttribute(
      "data-avatar-view",
      still ? "portrait" : "ready",
    );
    if (!still) {
      await expect(frame).toHaveAttribute("data-analysis", "synced");
      await activate(page.locator('.patient-framings input[value="cinema"]'));
    } else await expect(page.locator("canvas")).toHaveCount(0);
    await expect(audio).toHaveCount(1);
    await activate(page.locator(".phrase-toggle"));
    await activate(page.locator(".patient-play"));
    await expect
      .poll(() => audio.evaluate((el) => el.currentTime))
      .toBeGreaterThan(0.25);
    await activate(page.locator(".patient-play"));
    await expect(audio).toHaveJSProperty("paused", true);
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({
      path: resolve(folder, "offline-" + name + ".png"),
      scale: "css",
      fullPage: true,
    });
    const response = "Sample local response";
    await draft.fill(response);
    const part = (id) =>
      page.locator('.rehearsal-parts input[value="' + id + '"]');
    const openingLine = await page.locator("#rehearsal-line").textContent();
    await activate(part("followUp"));
    await expect(draft).toHaveValue("");
    await expect(page.locator("#rehearsal-line")).not.toHaveText(openingLine);
    await expect(audio).toHaveCount(1);
    if (!still) {
      await expect(frame).toHaveAttribute("data-analysis", "synced");
      await expect(frame).toHaveAttribute("data-framing", "cinema");
    }
    await activate(page.locator(".patient-play"));
    await expect
      .poll(() => audio.evaluate((el) => el.currentTime))
      .toBeGreaterThan(0.2);
    await draft.fill("Another local response");
    await activate(part("opening"));
    await expect(audio).toHaveJSProperty("paused", true);
    await expect(draft).toHaveValue(response);
    await activate(part("followUp"));
    await expect(draft).toHaveValue("Another local response");
    await activate(part("opening"));
    await activate(language);
    await expect(draft).toHaveValue("");
    await activate(language);
    await expect(draft).toHaveValue(response);
    await activate(page.locator('.patient-characters input[value="malik"]'));
    await expect(page.locator("h1")).toContainText("Malik");
    await expect(draft).toHaveValue("");
    await expect(audio).toHaveJSProperty("paused", true);
    await activate(page.locator('.patient-location input[value="meadow"]'));
    await expect(frame).toHaveAttribute("data-environment", "meadow");
    await activate(page.locator('.patient-characters input[value="violet"]'));
    await expect(draft).toHaveValue(response);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
    ).toBeLessThanOrEqual(1);
    await page.reload();
    await expect(draft).toHaveValue("");
    await expect(frame).toHaveAttribute(
      "data-avatar-view",
      still ? "portrait" : "ready",
    );
    expect(problems).toEqual([]);
    console.log(name, "passed offline");
  } catch (e) {
    console.error(name, problems.slice(0, 4));
    throw e;
  } finally {
    await browser.close();
  }
}
