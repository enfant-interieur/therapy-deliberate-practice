import type { Page } from "@playwright/test";
import { expect } from "./fixtures.ts";

// Run against a paused, opted-in scene with the Office camera still in the
// same page. Exercise actual decode failures and a real WebGL context loss.
export async function exerciseSceneRecovery(page: Page) {
  const frame = page.locator(".patient-avatar-frame");
  const shell = page.locator(".studio-shell");
  const radio = (name: string) =>
    page.getByRole("radio", { name, exact: true });
  const retry = page
    .locator(".patient-scenes")
    .getByRole("button", { name: "Try again" });
  const player = page.locator("audio[controls]");
  const before = await player.evaluate((el: HTMLAudioElement) => {
    el.dataset.session = "stable";
    return [el.currentTime, el.playbackRate];
  });
  const unchanged = async () => {
    await expect(player).toHaveAttribute("data-session", "stable");
    await expect(player).toHaveJSProperty("paused", true);
    await expect(player).toHaveJSProperty("currentTime", before[0]);
    await expect(player).toHaveJSProperty("playbackRate", before[1]);
  };
  const canvas = frame.locator("canvas");
  await canvas.evaluate((el) => {
    el.dataset.recovery = "initial";
  });
  await radio("Close-up").check();
  await page.route("**/scenes/therapist.webp", (r) => r.abort(), { times: 1 });
  await radio("Close-up").press("ArrowRight");
  await expect(
    page.getByText("Couldn’t load the dialogue view."),
  ).toBeVisible();
  await expect(radio("Close-up")).toBeChecked();
  await expect(frame).toHaveAttribute("data-framing", "close");
  await retry.click();
  await expect(frame).toHaveAttribute("data-framing", "dialogue");
  await expect(radio("Dialogue")).toBeChecked();
  await expect(frame.getByRole("img")).toHaveAccessibleName(
    /Office · Dialogue/,
  );
  await page.route("**/scenes/bench-seat.webp", (r) => r.abort(), { times: 1 });
  // The failed request can roll back the input before the click returns.
  // Check the stable selection on either side of the explicit retry.
  await radio("Bench").click();
  await expect(page.getByText("Couldn’t open “Bench”.")).toBeVisible();
  await expect(radio("Office")).toBeChecked();
  await expect(radio("Bench")).not.toBeChecked();
  await expect(frame).toHaveAttribute("data-environment", "office");
  await expect(shell).toHaveAttribute("data-scene", "office");
  await retry.press("Enter");
  await expect(radio("Bench")).toBeChecked();
  await expect(frame).toHaveAttribute("data-environment", "bench");
  await expect(shell).toHaveAttribute("data-scene", "bench");
  await expect(canvas).toHaveAttribute("data-recovery", "initial");
  await unchanged();

  // This triggers the browser's graphics recovery path rather than sending
  // a synthetic DOM event. The replacement must use a fresh context.
  await canvas.evaluate((el: HTMLCanvasElement) => {
    const ext = el.getContext("webgl2")?.getExtension("WEBGL_lose_context");
    if (!ext)
      throw Error("Test needs the Chromium WebGL context loss extension");
    ext.loseContext();
  });
  await expect(frame).toHaveAttribute("data-avatar-view", "unavailable");
  await expect(frame.locator(".patient-still img")).toBeVisible();
  await expect(frame).toHaveAttribute("data-framing", "wide");
  await expect(canvas).toHaveCount(0);
  await unchanged();
  await page.getByRole("button", { name: "Retry 3D", exact: true }).click();
  await frame.scrollIntoViewIfNeeded();
  await expect(frame).toHaveAttribute("data-avatar-view", "ready", {
    timeout: 18000,
  });
  await expect(frame).toHaveAttribute("data-environment", "bench");
  await expect(frame).toHaveAttribute("data-framing", "dialogue");
  await expect(canvas).not.toHaveAttribute("data-recovery");
  await expect(frame).toHaveAttribute("data-analysis", "synced");
  await unchanged();
}
