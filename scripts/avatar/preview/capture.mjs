import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { expect } from "@playwright/test";

export async function capturePreview(browser, output) {
  const file = pathToFileURL(resolve(output, "Therapy-3D-Preview.html")).href;
  const page = await browser.newPage({
    viewport: { width: 1440, height: 980 },
    serviceWorkers: "block",
  });
  const errors = [],
    requests = [];
  await page.route("**/*", (r) => {
    if (r.request().url() === file || r.request().url().startsWith("blob:"))
      return r.continue();
    requests.push(r.request().url().slice(0, 68));
    return r.abort();
  });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text().slice(0, 220));
  });
  const shot = async (label) => {
    await page.evaluate(
      () =>
        new Promise((ok) =>
          requestAnimationFrame(() => requestAnimationFrame(() => ok())),
        ),
    );
    await page.screenshot({
      path: resolve(output, label + ".png"),
      fullPage: true,
    });
  };
  try {
    await page.goto(file);
    const frame = page.locator(".patient-avatar-frame");
    await expect(frame).toHaveAttribute("data-avatar-view", "ready", {
      timeout: 12000,
    });
    await expect(frame).toHaveAttribute("data-analysis", "synced", {
      timeout: 7000,
    });
    const selectPerson = async (id) => {
      await page
        .locator('.patient-characters input[value="' + id + '"]')
        .check();
      await expect(frame).toHaveAttribute("data-character", id, {
        timeout: 12000,
      });
      await expect(frame.locator(".patient-image")).toHaveAttribute(
        "aria-busy",
        "false",
      );
    };
    await expect(frame).toHaveAttribute("data-character", "violet");
    await shot("desktop");
    await page.locator('.patient-framings input[value="dialogue"]').check();
    await expect(frame).toHaveAttribute("data-framing", "dialogue");
    await shot("dialogue");
    const play = page.locator(".patient-play");
    const voice = page.locator("audio");
    const initialSource = await voice.getAttribute("src");
    await play.click();
    await expect
      .poll(() => voice.evaluate((a) => a.currentTime))
      .toBeGreaterThan(0.35);
    await page.locator('.patient-framings input[value="close"]').check();
    await page.locator('.patient-location input[value="grove"]').check();
    await expect(frame).toHaveAttribute("data-environment", "grove");
    await selectPerson("nadia");
    await expect(voice).toHaveJSProperty("paused", false);
    await shot("talking");
    await play.click();
    await expect(voice).toHaveJSProperty("paused", true);
    const paused = await voice.evaluate((el) => el.currentTime);
    await selectPerson("malik");
    await shot("portrait");
    await page.locator(".preview-menu button").click();
    await expect(page.locator("html")).toHaveAttribute("lang", /^fr/);
    await page.locator('.patient-framings input[value="wide"]').check();
    for (const id of ["oak", "ritual", "bench", "meadow"]) {
      await page.locator('.patient-location input[value="' + id + '"]').check();
      await expect(frame).toHaveAttribute("data-environment", id);
    }
    await selectPerson("kenji");
    await expect(voice).toHaveJSProperty("currentTime", paused);
    await page.locator(".patient-match input").uncheck();
    await expect(page.locator(".studio-shell")).not.toHaveAttribute(
      "data-scene",
    );
    await page.locator(".patient-match input").check();
    for (const width of [1280, 1100, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 859 });
      await shot("fr-" + width);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      ).toBe(true);
    }
    await selectPerson("elise");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(frame.locator(".patient-still img")).toBeVisible();
    await expect(page.locator("canvas")).toHaveCount(0);
    await selectPerson("rafael");
    await expect(frame.locator(".patient-still img")).toBeVisible();
    await shot("reduced");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await expect(frame).toHaveAttribute("data-avatar-view", "ready", {
      timeout: 12000,
    });
    await expect(frame).toHaveAttribute("data-character", "rafael");
    await expect(voice).toHaveJSProperty("currentTime", paused);
    await expect(voice).toHaveAttribute("src", initialSource);
    const load = page.locator(".preview-load");
    const examples = await page
      .locator(".preview-line")
      .getAttribute("data-examples");
    expect(["cast", "single"]).toContain(examples);
    if (examples === "cast") {
      await expect(load).toBeVisible();
      // The held line can be resumed even after changing actors and language.
      // Load the new example now, then exercise all remaining voices at rest.
      await load.click();
      const quote = page.locator(".preview-line p");
      await expect(quote).toHaveAttribute("data-speaker", "rafael");
      await expect(quote).toHaveAttribute("lang", "fr");
      await expect(voice).toHaveJSProperty("paused", true);
      const urls = new Set();
      for (const lang of ["fr", "en"]) {
        if (lang === "en") await page.locator(".preview-menu button").click();
        for (const id of [
          "rafael",
          "nadia",
          "kenji",
          "malik",
          "elise",
          "violet",
        ]) {
          await selectPerson(id);
          await expect(quote).toHaveAttribute("data-speaker", id);
          await expect(quote).toHaveAttribute("lang", lang);
          await expect(voice).toHaveJSProperty("currentTime", 0);
          await expect
            .poll(() => voice.evaluate((a) => a.duration))
            .toBeGreaterThan(5);
          await expect(frame).toHaveAttribute("data-analysis", "synced", {
            timeout: 10000,
          });
          urls.add(await voice.getAttribute("src"));
        }
      }
      expect(urls.size).toBe(12);
      await expect(voice).toHaveAttribute("src", initialSource);
      console.log(
        "12 distinct English and French examples decoded with matching transcript and character",
      );
    } else {
      await expect(load).toHaveCount(0);
    }
    expect(errors).toEqual([]);
    expect(requests).toEqual([]);
    console.log(
      "Offline cast changes, playback, cameras, palette, reduced motion and viewport checks passed.",
    );
  } catch (e) {
    await shot("failure");
    console.log({ errors: errors.slice(0, 6), requests: requests.slice(0, 5) });
    throw e;
  } finally {
    await page.close();
  }
}
