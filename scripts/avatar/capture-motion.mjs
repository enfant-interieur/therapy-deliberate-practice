// Step a practice clip on its own clock so a software GPU can capture
// complete frames even when a screenshot takes longer than one frame.
import { resolve } from "node:path";
import { line } from "./demo-line.mjs";

// The tour includes two seconds of establishing footage before the voice
// and three two-second cutaways at the end. The uninterrupted take is the
// Dialogue angle from start to finish. Neither edit changes the application.
export async function captureMotion(page, output, mode, person = "violet") {
  const poses = mode === "--poses",
    tour = mode === "--tour";
  const info = await page.evaluate(
    async ({ line, poses, person }) => {
      const { rate, shapes, articulation, measureFrames, gazeTime } =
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
      window.draw = (frame, time, shape, voiced) => {
        const motion = shape
          ? {
              emphasis: 0.38,
              lift: 0.1,
              phrase: 0,
              lips: Object.fromEntries(
                shapes.map((k) => [k, Number(shape === k)]),
              ),
            }
          : voiced
            ? speech?.(time)
            : undefined;
        pending = { frame, time, motion };
        window.scene.invalidate();
      };
      return {
        duration,
        shapes,
        glances: [1.87, 2.3, 4.9].map((t) => gazeTime(t, person)),
      };
    },
    { line, poses, person },
  );
  const fps = 24;
  const tests = [
    ...info.shapes.map((shape) => ({ shape, time: 0 })),
    ...info.glances.map((time) => ({ time })),
    { time: 0 },
  ];
  const lead = tour ? 2 * fps : 0;
  const end = lead + Math.ceil((info.duration ?? 0) * fps);
  const frames = poses ? tests.length : end + (tour ? 6 * fps : 0);
  let shot;
  for (let i = 0; i < frames; i++) {
    const voiced = !poses && i >= lead && i < end;
    const { time, shape } = poses
      ? tests[i]
      : { time: (i < lead ? i : i - lead) / fps };
    const next = poses
      ? "office-close"
      : !tour
        ? "office-dialogue"
        : i < lead
          ? "office-wide"
          : i >= end
            ? ["bench-wide", "oak-wide", "meadow-wide"][
                Math.floor((i - end) / (2 * fps))
              ]
            : time < 1.7
              ? "office-dialogue"
              : time < 5.2
                ? "office-close"
                : time < 7.08
                  ? "grove-medium"
                  : "ritual-wide";
    if (next !== shot) {
      await page.evaluate((parts) => window.display(...parts), next.split("-"));
      shot = next;
    }
    await page.evaluate(
      (args) => window.draw(...args),
      [i, time, shape, voiced],
    );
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
        clip: { x: 505, y: 35, width: 608, height: 633 },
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
