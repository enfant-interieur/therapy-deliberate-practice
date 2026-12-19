// Optional authoring tool, scoped to the synthetic artwork in ./reference.
// Model data and WASM live outside this tree. Never use them in the site.
import { chromium } from "playwright";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve, join } from "node:path";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";

const [tools, output, ...names] = process.argv.slice(2);
assert(tools && output && names.length);
await mkdir(output, { recursive: true });
const vision = resolve(tools, "node_modules/@mediapipe/tasks-vision");
const origin = "http://127.0.0.1:5173";
const routes = new Map();
async function asset(file, path, contentType, sha) {
  const body = await readFile(path);
  if (sha) assert.equal(createHash("sha256").update(body).digest("hex"), sha);
  routes.set("/" + file, { contentType, body });
}
await asset("vision.mjs", join(vision, "vision_bundle.mjs"), "text/javascript");
for (const suffix of ["", "_nosimd"]) {
  for (const ext of ["js", "wasm"]) {
    const name = "wasm/vision_wasm" + suffix + "_internal." + ext;
    await asset(
      name,
      join(vision, name),
      ext === "js" ? "text/javascript" : "application/wasm",
    );
  }
}
await asset(
  "face.task",
  join(tools, "face_landmarker.task"),
  "application/octet-stream",
  "64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff",
);
await asset(
  "pose.task",
  join(tools, "pose_landmarker_full.task"),
  "application/octet-stream",
  "5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1",
);
for (const name of names) {
  assert(/^(seated-)?[a-z]+$/.test(name));
  await asset(
    name + ".png",
    new URL("./reference/" + name + ".png", import.meta.url),
    "image/png",
  );
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === "/")
      return route.fulfill({
        body: "<!doctype html><title>Local character fitting</title>",
        contentType: "text/html",
      });
    const file = routes.get(url.pathname);
    return file ? route.fulfill(file) : route.abort();
  });
  await page.goto(origin);
  const data = await page.evaluate(async (names) => {
    const { FaceLandmarker, PoseLandmarker, FilesetResolver } =
      await import("/vision.mjs");
    const wasm = await FilesetResolver.forVisionTasks("/wasm");
    const models = {};
    const results = {};
    for (const name of names) {
      const pose = name.startsWith("seated-");
      const key = pose ? "pose" : "face";
      const model = (models[key] ??= await (
        pose ? PoseLandmarker : FaceLandmarker
      ).createFromOptions(wasm, {
        baseOptions: { modelAssetPath: "/" + key + ".task", delegate: "CPU" },
        runningMode: "IMAGE",
      }));
      const img = new Image();
      img.src = "/" + name + ".png";
      await img.decode();
      const result = model.detect(img);
      const landmarks = (pose ? result.landmarks : result.faceLandmarks)[0];
      if (!landmarks) throw Error("Reference landmarks missing for " + name);
      const { naturalWidth: w, naturalHeight: h } = img;
      const round = (x) => Math.round(10 * x) / 10;
      results[name] = {
        w,
        h,
        landmarks: landmarks.map(({ x, y, z }) => [
          round(x * w),
          round(y * h),
          round(z * w),
        ]),
      };
    }
    for (const model of Object.values(models)) model.close();
    return results;
  }, names);
  for (const [name, info] of Object.entries(data)) {
    const checksum = createHash("sha256")
      .update(routes.get("/" + name + ".png").body)
      .digest("hex");
    const { w, h, landmarks } = info;
    const lines = landmarks
      .map((p) => "    [" + p.join(", ") + "]")
      .join(",\n");
    await writeFile(
      join(output, name + ".json"),
      '{\n  "sha256": "' +
        checksum +
        '",\n  "w": ' +
        w +
        ',\n  "h": ' +
        h +
        ',\n  "landmarks": [\n' +
        lines +
        "\n  ]\n}\n",
    );
    console.log(name, info.w, info.h, info.landmarks.length);
  }
} finally {
  await browser.close();
}
