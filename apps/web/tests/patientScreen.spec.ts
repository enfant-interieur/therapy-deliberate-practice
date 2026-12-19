import {
  expect,
  expectNoSeriousAccessibilityViolations,
  test,
} from "./fixtures";
import { installPractice } from "./patientVoice";

test.use({ hasTouch: true, viewport: { width: 844, height: 390 } });

for (const support of ["unavailable", "denied"] as const) {
  test(
    "the stage fills the viewport and returns to the draft when full screen is " +
      support,
    async ({ page }) => {
      test.setTimeout(55000);
      const denied = support === "denied";
      await page.addInitScript((blocked) => {
        const method = blocked
          ? () =>
              Promise.reject(new DOMException("Unavailable", "NotAllowedError"))
          : undefined;
        Object.defineProperty(Element.prototype, "requestFullscreen", {
          value: method,
        });
        Object.defineProperty(Element.prototype, "webkitRequestFullscreen", {
          value: undefined,
        });
        // Cover both native top-layer popovers and plain fixed positioning.
        if (blocked)
          Object.defineProperty(HTMLElement.prototype, "showPopover", {
            value: undefined,
          });
      }, denied);
      if (denied) await page.emulateMedia({ reducedMotion: "reduce" });
      const requests = await installPractice(page);
      await page.goto("/practice/voice-task?session=demo");
      const button = (name: string) =>
        page.getByRole("button", { name, exact: true });
      const stage = page.locator(".patient-stage"),
        frame = stage.locator(".patient-avatar-frame");
      await page.getByRole("radio", { name: /^Type/ }).check();
      const draft = page.getByLabel("Written response", { exact: true });
      await draft.fill("This draft must survive.");
      await button("Show 3D patient").tap();
      await frame.scrollIntoViewIfNeeded();
      await expect(frame).toHaveAttribute(
        "data-avatar-view",
        denied ? "portrait" : "ready",
        { timeout: 18000 },
      );
      await button("Switch to audio").tap();
      await button("Pause patient audio").tap();
      const voice = page.locator("audio[controls]");
      await voice.evaluate((el: HTMLAudioElement) => {
        el.dataset.retained = "yes";
        el.currentTime = 2.5;
        el.playbackRate = 1.25;
      });
      const count = requests.downloads;
      await button("Enter full screen").tap();
      await expect(stage).toHaveAttribute("data-windowed", "true");
      await expect(stage).toHaveAttribute("aria-modal", "true");
      await expect(stage).toHaveAttribute("data-compact", "true");
      await expect(button("Play patient audio")).toBeInViewport();
      await expect(button("Exit full screen")).toBeInViewport();
      await expect(stage.locator(".patient-characters")).toBeHidden();
      await expect(stage.locator(".patient-voice-mode p")).toBeVisible();
      const size = await stage.boundingBox();
      expect(size?.width).toBeCloseTo(844, 0);
      expect(size?.height).toBeCloseTo(390, 0);
      await expectNoSeriousAccessibilityViolations(page);
      await button("Show scene controls").tap();
      await expect(stage.locator(".patient-characters")).toBeVisible();
      await page.getByRole("radio", { name: "Malik", exact: true }).tap();
      await expect(frame).toHaveAttribute("data-character", "malik");
      await button("Hide scene controls").tap();
      await page.setViewportSize({ width: 390, height: 784 });
      await expect(stage.locator(".patient-characters")).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      ).toBe(true);
      await button("Exit full screen").focus();
      await page.keyboard.press("Escape");
      await expect(stage).toHaveAttribute("data-expanded", "false");
      await expect(button("Enter full screen")).toBeFocused();
      await expect(stage).not.toHaveAttribute("popover", "manual");
      await expect(draft).toBeEditable();
      await expect(draft).toHaveValue("This draft must survive.");
      await expect(voice).toHaveAttribute("data-retained", "yes");
      await expect(voice).toHaveJSProperty("paused", true);
      await expect(voice).toHaveJSProperty("currentTime", 2.5);
      await expect(voice).toHaveJSProperty("playbackRate", 1.25);
      expect(requests.downloads).toBe(count);
      if (denied) expect(requests.renderer).toBe(0);
    },
  );
}
