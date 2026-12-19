// Step a practice clip on its own clock so a software GPU can capture
// complete frames even when a screenshot takes longer than one frame.
import { resolve } from "node:path";
import { line } from "./demo-line.mjs";

export async function captureMotion(page, output, poses) {
  const info = await page.evaluate(
    async ({ line, poses }) => {
      const { rate, shapes, articulation, measureFrames } =
        await import("/capture.js");
      let speech, duration;
      if (!poses) {
        const bytes = await (await fetch("/narration.wav")).arrayBuffer();
        const clip = await new OfflineAudioContext(1, 1, rate).decodeAudioData(
          bytes,
        );
        duration = clip.duration;
        speech = await articulation(clip, measureFrames(clip), () => true, {
          text: line,
          language: "en",
        });
        if (!speech) throw new Error("Could not analyse example cue");
      }
      let pending;
      window.scene.setNarration({
        active: () => Boolean(pending),
        pose: () => {
          if (!pending) return { time: 0 };
          const pose = pending;
          pending = undefined;
          window.lastFrame = pose.frame;
          return pose;
        },
      });
      window.draw = (frame, time, shape) => {
        const motion = shape
          ? {
              emphasis: 0.38,
              lift: 0.1,
              phrase: 0,
              lips: Object.fromEntries(
                shapes.map((k) => [k, Number(shape === k)]),
              ),
            }
          : speech?.(time);
        pending = { frame, time, motion };
        window.scene.invalidate();
      };
      return { duration, shapes };
    },
    { line, poses },
  );
  const fps = 24;
  const tests = [
    ...info.shapes.map((shape) => ({ shape, time: 0 })),
    { time: 1.87 },
    { time: 2.3 },
    { time: 4.9 },
    { time: 0 },
  ];
  const frames = poses ? tests.length : Math.ceil(info.duration * fps);
  let shot;
  for (let i = 0; i < frames; i++) {
    const { time, shape } = poses ? tests[i] : { time: i / fps };
    const next = poses
      ? "office-close"
      : time < 1.7
        ? "office-wide"
        : time < 5.2
          ? "office-close"
          : time < 7.08
            ? "grove-medium"
            : time < 8.14
              ? "bench-wide"
              : time < 9.14
                ? "oak-wide"
                : "meadow-wide";
    if (next !== shot) {
      await page.evaluate((parts) => window.display(...parts), next.split("-"));
      shot = next;
    }
    await page.evaluate((args) => window.draw(...args), [i, time, shape]);
    await page.waitForFunction(
      (i) => window.failed || window.lastFrame === i,
      i,
      { timeout: 12000 },
    );
    await page.evaluate(
      () => new Promise((ok) => requestAnimationFrame(() => ok())),
    );
    if (await page.evaluate(() => window.failed))
      throw new Error("Scene failed at frame " + i);
    const frame = String(i).padStart(4, "0");
    if (poses)
      await page.screenshot({
        path: resolve(output, "pose" + frame + ".png"),
        clip: { x: 580, y: 55, width: 475, height: 522 },
      });
    else
      await page.screenshot({
        path: resolve(output, "frame" + frame + ".jpg"),
        type: "jpeg",
        quality: 96,
      });
    if (poses || i % 24 === 0) console.log(frame, shot, shape ?? time);
  }
  console.log("Frames", frames);
}
