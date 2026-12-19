// Measure actual WebGL submissions in the local standalone preview. Run
// sequentially so competing test pages cannot distort the frame cadence.
import { chromium } from "playwright";
import { expect } from "@playwright/test";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { writeFile } from "node:fs/promises";

const [file, destination, mode = "close", person = "violet"] =
  process.argv.slice(2);
assert(
  file && destination && ["wide", "close", "dialogue", "medium"].includes(mode),
);
const browser = await chromium.launch({
  args:
    process.env.AVATAR_METAL === "1"
      ? ["--use-gl=angle", "--use-angle=metal"]
      : ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 980 },
  });
  const faults = [];
  page.on("pageerror", (e) => faults.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" || /INVALID_OPERATION/.test(m.text()))
      faults.push(m.text().slice(0, 360));
  });
  await page.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype;
    const live = {},
      frames = [];
    let stamp = -1;
    for (const name of [
      "Texture",
      "Buffer",
      "Program",
      "Framebuffer",
      "Renderbuffer",
      "VertexArray",
    ]) {
      live[name] = 0;
      const create = proto["create" + name],
        remove = proto["delete" + name];
      const alive = new WeakSet();
      proto["create" + name] = function (...args) {
        const result = create.apply(this, args);
        if (result) {
          live[name]++;
          alive.add(result);
        }
        return result;
      };
      proto["delete" + name] = function (value) {
        if (alive.delete(value)) live[name]--;
        return remove.call(this, value);
      };
    }
    for (const fn of [
      "drawElements",
      "drawArrays",
      "drawElementsInstanced",
      "drawArraysInstanced",
    ]) {
      const draw = proto[fn];
      proto[fn] = function (...args) {
        if (this.canvas.isConnected) {
          const now = document.timeline.currentTime;
          if (stamp !== now) {
            stamp = now;
            frames.push({
              time: now,
              width: this.canvas.width,
              height: this.canvas.height,
              draws: 0,
            });
          }
          frames.at(-1).draws++;
        }
        return draw.apply(this, args);
      };
    }
    window.monitor = { live, frames };
  });
  await page.goto(pathToFileURL(resolve(file)).href);
  const frame = page.locator(".patient-avatar-frame");
  await expect(frame).toHaveAttribute("data-avatar-view", "ready", {
    timeout: 20000,
  });
  await expect(frame).toHaveAttribute("data-analysis", "synced", {
    timeout: 15000,
  });
  const cast = page.locator(".patient-characters");
  async function select(id) {
    await cast.locator('input[value="' + id + '"]').check();
    await expect(frame).toHaveAttribute("data-character", id);
    await page.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => requestAnimationFrame(done)),
          ),
        ),
    );
  }
  if (person !== "violet") await select(person);
  await page.locator('.patient-framings input[value="' + mode + '"]').check();
  await expect(frame).toHaveAttribute("data-framing", mode);
  const idle = await page.evaluate(async () => {
    await new Promise((done) => setTimeout(done, 350));
    const start = window.monitor.frames.length;
    await new Promise((done) => setTimeout(done, 600));
    return window.monitor.frames.length - start;
  });
  assert.equal(idle, 0);
  await page.locator(".patient-play").click();
  const result = await page.evaluate(async () => {
    const { frames, live } = window.monitor;
    const audio = document.querySelector("audio");
    const canvas = document.querySelector("canvas");
    const gl = canvas.getContext("webgl2");
    const report = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = report
      ? gl.getParameter(report.UNMASKED_RENDERER_WEBGL)
      : "WebGL 2";
    if (audio.paused)
      await new Promise((done) =>
        audio.addEventListener("playing", done, { once: true }),
      );
    // Exclude one second of warm-up, use six full seconds of steady playback.
    const waitFor = (t) =>
      new Promise((done) => {
        const poll = () => {
          if (audio.currentTime >= t || audio.ended) done();
          else requestAnimationFrame(poll);
        };
        poll();
      });
    await waitFor(1);
    const begin = frames.length,
      from = performance.now();
    await waitFor(Math.min(audio.duration - 0.15, 7));
    const elapsed = (performance.now() - from) / 1000;
    const shots = frames.slice(begin);
    audio.pause();
    const gaps = shots
      .slice(1)
      .map((s, i) => s.time - shots[i].time)
      .sort((a, b) => a - b);
    const sizes = {};
    for (const s of shots) {
      const key = s.width + "x" + s.height;
      sizes[key] = (sizes[key] ?? 0) + 1;
    }
    return {
      renderer,
      elapsed,
      frameCount: shots.length,
      submissionsPerSecond: shots.length / elapsed,
      medianIntervalMs: gaps[Math.floor(gaps.length * 0.5)],
      p95IntervalMs: gaps[Math.floor(gaps.length * 0.95)],
      sizes,
      live: { ...live },
      audioSeconds: audio.currentTime,
    };
  });
  let swaps;
  if (await cast.count()) {
    swaps = [];
    for (const id of [
      "malik",
      "elise",
      "kenji",
      "nadia",
      "rafael",
      "violet",
      "malik",
      "violet",
    ]) {
      const now = Date.now();
      await select(id);
      swaps.push({
        id,
        ms: Date.now() - now,
        live: await page.evaluate(() => ({ ...window.monitor.live })),
      });
    }
  }
  assert.deepEqual(faults, []);
  const data = { person, mode, idle, ...result, swaps };
  await writeFile(destination, JSON.stringify(data, null, 2) + "\n");
  console.log(mode, person, result, swaps?.at(-1));
  assert(result.frameCount > 1);
  if (swaps) assert.deepEqual(swaps.at(-1).live, swaps.at(-3).live);
} finally {
  await browser.close();
}
