// Isolated browser fixture for reviewing the real stage, with no learner or
// live service. Supply a local synthetic narration.wav for the example line.
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  expect,
  installAuthenticatedBrowser,
  expectNoSeriousAccessibilityViolations,
} from "../../apps/web/tests/fixtures.ts";
import { installPractice } from "../../apps/web/tests/patientVoice.ts";
import { line } from "./demo-line.mjs";
import { exerciseSceneRecovery } from "../../apps/web/tests/patientRecovery.ts";
export async function capturePractice(browser, local, output, dev = false) {
  const audio = await readFile(resolve(output, "narration.wav"));
  for (const device of [
    { width: 1440, height: 1020, lang: "en" },
    { width: 360, height: 805, lang: "en" },
    { width: 768, height: 990, lang: "fr", reduced: true },
  ]) {
    const { width, height, lang, reduced } = device;
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: 1,
      serviceWorkers: "block",
      reducedMotion: reduced ? "reduce" : "no-preference",
    });
    const page = await context.newPage();
    const problems = [];
    page.on("pageerror", (error) => problems.push(error.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") console.log(msg.text().slice(0, 300));
    });
    await page.route("**/*", (r) => {
      const u = new URL(r.request().url());
      if (u.origin !== local || u.pathname.startsWith("/api/"))
        return r.abort();
      if (dev) return r.continue();
      const path =
        r.request().isNavigationRequest() && u.pathname.startsWith("/practice/")
          ? "index.html"
          : u.pathname.slice(1);
      if (!/^[a-zA-Z0-9_./-]+$/.test(path) || path.includes(".."))
        return r.abort();
      return r.fulfill({
        path: fileURLToPath(
          new URL("../../apps/web/dist/" + path, import.meta.url),
        ),
      });
    });
    await page.addInitScript(
      (lng) => localStorage.setItem("i18nextLng", lng),
      lang,
    );
    await installAuthenticatedBrowser(page, { hasOpenAiKey: true });
    const requests = await installPractice(page, { audio, text: line });
    const stage = page.locator(".patient-stage");
    const frame = stage.locator(".patient-avatar-frame");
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
    const photo = async (label, element) => {
      const path = resolve(output, label + "-" + width + ".png");
      await page.evaluate(
        () =>
          new Promise((done) =>
            requestAnimationFrame(() =>
              requestAnimationFrame(() => requestAnimationFrame(() => done())),
            ),
          ),
      );
      if (element) await element.screenshot({ path, timeout: 10000 });
      else await page.screenshot({ path });
      console.log(path);
    };
    const inside = () =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      );
    try {
      await page.goto(local + "/practice/voice-task?session=demo");
      const show = page.locator(".patient-avatar-toggle");
      await expect(show).toBeVisible();
      expect(requests.renderer).toBe(0);
      if (width === 1440) {
        await page.getByRole("radio", { name: /^Type/ }).check();
        await page
          .getByLabel("Written response", { exact: true })
          .fill("Keep my response.");
      }
      await show.click();
      await frame.scrollIntoViewIfNeeded();
      await expect(frame).toHaveAttribute(
        "data-avatar-view",
        reduced ? "portrait" : "ready",
        { timeout: 19000 },
      );
      await expect(frame).toHaveAttribute("data-environment", "office");
      await page
        .locator(".patient-avatar-card")
        .evaluate((el) => el.scrollIntoView({ block: "center" }));
      await photo("practice");
      await photo("office", stage);
      expect(await inside()).toBe(true);
      if (width === 1440) await expectNoSeriousAccessibilityViolations(page);
      const choose = async (id) => {
        await page.locator(".patient-location input[value=" + id + "]").check();
        await expect(frame).toHaveAttribute("data-environment", id);
        await expect(page.locator(".studio-shell")).toHaveAttribute(
          "data-scene",
          id,
        );
      };
      if (reduced) {
        await choose("grove");
        await selectPerson("elise");
        await photo("forest-still", stage);
        expect(requests.renderer).toBe(0);
        await expect(frame.locator("canvas")).toHaveCount(0);
        await expect(frame.locator(".patient-still img")).toBeVisible();
      } else {
        const shot = async (name) => {
          await page
            .locator(".patient-framings input[value=" + name + "]")
            .check();
          await expect(frame).toHaveAttribute("data-framing", name);
        };
        await frame
          .locator("canvas")
          .evaluate((el) => (el.dataset.actor = "first"));
        if (width === 1440) {
          await page.locator(".patient-audio-mode").click();
          await expect(frame).toHaveAttribute("data-analysis", "synced", {
            timeout: 10000,
          });
          await page.locator(".patient-play").click();
          await page.locator("audio[controls]").evaluate((el) => {
            el.currentTime = 3;
            el.playbackRate = 1.25;
          });
          await exerciseSceneRecovery(page);
          await expect(
            page.getByLabel("Written response", { exact: true }),
          ).toHaveValue("Keep my response.");
          await choose("office");
          await frame.locator("canvas").evaluate((el) => {
            el.dataset.actor = "first";
          });
          console.log(
            "Verified recovery from a missing listener, seat and WebGL context loss",
          );
        }
        await selectPerson(width === 1440 ? "malik" : "rafael");
        await shot("dialogue");
        await photo("office-dialogue", stage);
        await choose("ritual");
        await shot("wide");
        await photo("ritual", stage);
        await shot("medium");
        await choose("grove");
        await photo("forest", stage);
        await shot("close");
        if (width === 1440) {
          await page.locator("audio[controls]").evaluate((el) => {
            el.currentTime = 1;
            return el.play();
          });
        } else await page.locator(".patient-audio-mode").click();
        await expect(frame).toHaveAttribute("data-analysis", "synced", {
          timeout: 10000,
        });
        await expect(page.locator(".patient-wave span")).toHaveCount(52);
        const player = page.locator("audio[controls]");
        await selectPerson(width === 1440 ? "nadia" : "kenji");
        await expect(player).toHaveJSProperty("paused", false);
        await page
          .getByRole("button", { name: "Pause patient audio", exact: true })
          .press("Enter");
        await expect(player).toHaveJSProperty("paused", true);
        await player.evaluate(
          (el) =>
            new Promise((resolve) => {
              el.addEventListener("seeked", () => resolve(), { once: true });
              el.currentTime = 2.25;
            }),
        );
        await photo("speaking", stage);
        await player.evaluate((el) => {
          el.currentTime = 3;
          el.playbackRate = 1.25;
        });
        await choose("bench");
        await shot("wide");
        await choose("oak");
        await choose("meadow");
        await selectPerson(width === 1440 ? "elise" : "malik");
        if (width === 1440) await expectNoSeriousAccessibilityViolations(page);
        await photo("meadow", stage);
        await expect(player).toHaveJSProperty("currentTime", 3);
        await expect(player).toHaveJSProperty("playbackRate", 1.25);
        await expect(frame.locator("canvas")).toHaveAttribute(
          "data-actor",
          "first",
        );
        const expand = page.locator(".patient-expand");
        if (width === 1440 && (await expand.count())) {
          await expand.click();
          await expect(stage).toHaveAttribute("data-expanded", "true");
          await photo("expanded");
          await expand.click();
          await expect(stage).toHaveAttribute("data-expanded", "false");
        }
        expect(requests.downloads).toBe(1);
        await page.locator(".patient-match input").uncheck();
        await expect(page.locator(".studio-shell")).not.toHaveAttribute(
          "data-scene",
        );
      }
      expect(await inside()).toBe(true);
      expect(problems).toEqual([]);
      console.log({ width, requests });
    } catch (e) {
      await photo("failure");
      console.log(problems.slice(0, 3));
      throw e;
    } finally {
      await context.close();
    }
  }
}
