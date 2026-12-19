// Render with the same camera, material pipeline and shadow math used by practice.
// No server, account or API is needed except for --practice-dev.
// The optional talking take and practice fixture use a local synthetic recording.
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
const [output, port = "5173", ...places] = process.argv.slice(2);
if (!output || !/^\d{2,5}$/.test(port))
  throw Error(
    "Usage: node scripts/avatar/render-scenes.mjs OUTPUT_DIR PORT [SETTING ...]",
  );
const local = "http://127.0.0.1:" + port;
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  args:
    process.env.AVATAR_METAL === "1"
      ? ["--use-gl=angle", "--use-angle=metal"]
      : ["--enable-unsafe-swiftshader"],
});
try {
  if (places[0] === "--preview") {
    const { capturePreview } = await import("./preview/capture.mjs");
    await capturePreview(browser, output);
  } else if (["--practice", "--practice-dev"].includes(places[0])) {
    const { capturePractice } = await import("./capture-practice.mjs");
    await capturePractice(
      browser,
      local,
      output,
      places[0] === "--practice-dev",
    );
  } else {
    const stage = await build({
      configFile: false,
      define: { "process.env.NODE_ENV": JSON.stringify("production") },
      logLevel: "error",
      publicDir: false,
      build: {
        write: false,
        minify: false,
        lib: {
          entry: fileURLToPath(new URL("./scene-capture.mjs", import.meta.url)),
          formats: ["es"],
        },
      },
    });
    const code = stage[0].output.find(
      (e) => e.type === "chunk" && e.isEntry,
    )?.code;
    if (!code) throw Error("Missing local scene build");
    const page = await browser.newPage({
      viewport: { width: 1440, height: 810 },
      deviceScaleFactor: 1,
      serviceWorkers: "block",
    });
    const issues = [];
    page.on("console", (msg) => {
      if (
        msg.type() === "error" ||
        /INVALID_OPERATION|Shader Error/.test(msg.text())
      )
        issues.push(msg.text());
      if (["warning", "error"].includes(msg.type()))
        console.log(msg.text().slice(0, 1000));
    });
    page.on("pageerror", (err) => issues.push(err.message));
    page.on("requestfailed", (req) =>
      console.error("failed", req.url(), req.failure()),
    );
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== local) return route.abort();
      if (url.pathname === "/narration.wav")
        return route.fulfill({
          path: resolve(output, "narration.wav"),
          contentType: "audio/wav",
        });
      if (url.pathname === "/patient-preview")
        return route.fulfill({
          contentType: "text/html",
          body: '<!doctype html><html><head><title>Patient</title></head><body style="margin:0"><canvas style="display:block;width:100vw;height:100vh;"></canvas></body></html>',
        });
      if (url.pathname === "/capture.js")
        return route.fulfill({ contentType: "text/javascript", body: code });
      if (
        /^\/avatars\/(?:patient-[a-z]+\.glb|scenes\/[a-z-]+\.webp)$/.test(
          url.pathname,
        )
      ) {
        return route.fulfill({
          path: fileURLToPath(
            new URL("../../apps/web/public" + url.pathname, import.meta.url),
          ),
        });
      }
      return route.abort();
    });
    await page.goto(local + "/patient-preview");
    const { list, characters } = await page.evaluate(async () => {
      const [
        { mountPatientScene, environments, asSceneUrl, characters },
        asset,
      ] = await Promise.all([
        import("/capture.js"),
        fetch("/avatars/patient-violet.glb"),
      ]);
      const canvas = document.querySelector("canvas");
      const controller = new AbortController();
      window.scene = await mountPatientScene(
        canvas,
        controller.signal,
        await asset.arrayBuffer(),
        (error) => {
          window.failed = true;
          console.error("Render error", error?.stack ?? error);
        },
        () => (window.drawn = true),
      );
      let selected = "violet";
      window.selectPerson = async (id) => {
        if (id === selected) return;
        if (!characters.includes(id)) throw Error("Unknown character " + id);
        const response = await fetch("/avatars/patient-" + id + ".glb");
        await window.scene.replaceSpeaker(
          await response.arrayBuffer(),
          controller.signal,
        );
        selected = id;
      };
      window.display = async (id, view) => {
        async function load(kind) {
          const img = new Image();
          img.src = asSceneUrl(id, kind);
          await img.decode();
          return img;
        }
        const [image, seat, guide] = await Promise.all([
          load("room"),
          load("seat"),
          id === "ritual" || view === "dialogue" ? load("guide") : undefined,
        ]);
        window.scene.setEnvironment({ id, image, seat, guide });
        window.scene.setFraming(view);
      };
      return { list: environments, characters };
    });
    if (["--poses", "--take", "--tour", "--cast"].includes(places[0])) {
      if (places[1])
        await page.evaluate((person) => window.selectPerson(person), places[1]);
      const { captureMotion } = await import("./capture-motion.mjs");
      await captureMotion(page, output, places[0], places[1]);
    } else
      for (const item of places.length ? places : list) {
        const [person, id] = item.includes(":")
          ? item.split(":")
          : ["violet", item];
        const [location, view = "wide"] = id.split("-");
        if (
          !characters.includes(person) ||
          !list.includes(location) ||
          !["wide", "medium", "close", "dialogue"].includes(view)
        )
          throw Error("Unknown setting " + id);
        await page.evaluate(
          async ([person, key, view]) => {
            await window.selectPerson(person);
            await window.display(key, view);
          },
          [person, location, view],
        );
        await page.waitForFunction(
          () => window.failed || window.drawn,
          undefined,
          {
            timeout: 30000,
          },
        );
        // All three image decodes and model replacement have already completed.
        await page.evaluate(
          () =>
            new Promise((ok) =>
              requestAnimationFrame(() =>
                requestAnimationFrame(() => requestAnimationFrame(() => ok())),
              ),
            ),
        );
        if (await page.evaluate(() => window.failed))
          throw Error("Unable to present the scene");
        if (issues.length) throw Error(issues[0].slice(0, 2500));
        const path = resolve(output, item.replace(":", "-") + ".png");
        await page.screenshot({ path, timeout: 30000 });
        console.log(path);
      }
    await page.evaluate(() => window.scene.dispose());
    if (issues.length) throw Error(issues[0].slice(0, 2500));
  }
} finally {
  await browser.close();
}
