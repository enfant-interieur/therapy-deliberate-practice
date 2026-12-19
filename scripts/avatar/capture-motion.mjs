// Step a practice clip on its own clock so a software GPU can capture
// complete frames even when a screenshot takes longer than one frame.
import { resolve } from "node:path";
import { line } from "./demo-line.mjs";
import { excerpts } from "./demo-cast.mjs";
import { characterName } from "../../apps/web/src/components/patient-avatar/cast.ts";
const locations = {
  office: "Consulting room",
  grove: "Cedar grove",
  bench: "Lakeside bench",
  meadow: "Alpine meadow",
  oak: "Under the oak",
  ritual: "Forest gathering",
};

// The tour includes two seconds of establishing footage before the voice
// and three two-second cutaways at the end. The uninterrupted take is the
// Dialogue angle from start to finish. Neither edit changes the application.
export async function captureMotion(page, output, mode, person = "violet") {
  const poses = mode === "--poses",
    tour = mode === "--tour";
  const excerpt = mode === "--cast" ? excerpts[person] : null;
  if (mode === "--cast" && !excerpt)
    throw Error("Unknown cast excerpt " + person);
  const info = await page.evaluate(
    async ({ line, poses, person, title }) => {
      let credit;
      if (title) {
        credit = document.createElement("div");
        credit.style.cssText =
          "position:fixed;inset:auto auto 0 0;box-sizing:border-box;padding:155px 0 61px 76px;width:590px;pointer-events:none;color:#fffbf4;text-shadow:0 2px 8px #0d0602b3;background:radial-gradient(ellipse at left bottom,#170d09c4 0%,#1b0d074a 47%,transparent 73%)";
        const location = document.createElement("div");
        location.style.cssText =
          "font:600 14px/1.3 -apple-system,BlinkMacSystemFont,sans-serif;letter-spacing:.21em;text-transform:uppercase;color:#ffdfb2;margin-bottom:8px";
        location.textContent = title.place;
        const name = document.createElement("div");
        name.style.cssText =
          "font:normal 52px/1 Georgia,serif;letter-spacing:-.02em";
        name.textContent = title.name;
        credit.append(location, name);
        document.body.appendChild(credit);
      }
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
        // Manual invalidations below supply each exact frame. A slow PNG
        // encoder should never trigger real-time resolution reduction.
        active: () => false,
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
        if (credit)
          credit.style.opacity = String(
            Math.min(
              1,
              Math.max(0, (title.cut - time) / 0.23),
              0.65 + time * 2,
            ),
          );
        pending = { frame, time, motion };
        window.scene.invalidate();
      };
      return {
        duration,
        shapes,
        glances: [1.87, 2.3, 4.9].map((t) => gazeTime(t, person)),
      };
    },
    {
      line: excerpt?.text ?? line,
      poses,
      person,
      title: excerpt
        ? {
            name: characterName[person],
            place: locations[excerpt.room],
            cut: excerpt.cut,
          }
        : null,
    },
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
    const next = excerpt
      ? excerpt.room + "-" + (time < excerpt.cut ? "wide" : excerpt.view)
      : poses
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
        clip: { x: 534, y: 2, width: 608, height: 625 },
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
