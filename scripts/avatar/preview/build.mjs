// Produce one private, offline review file. No server, session, account,
// microphone permission or connection to the practice API is needed.
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { line } from "../demo-line.mjs";
import assert from "node:assert/strict";

const [wav, dest] = process.argv.slice(2);
assert(wav && dest, "Expected example speech WAV and output HTML paths");
const dir = fileURLToPath(new URL("./", import.meta.url));
const web = join(dir, "../../../apps/web");
const assets = join(web, "public/avatars");
const files = Object.create(null);
const put = async (path, key) =>
  (files[key] = (await readFile(path)).toString("base64"));
await put(wav, "narration.wav");
await put(join(web, "public/brand/studio-mark.svg"), "studio-mark.svg");
await put(join(assets, "patient-violet.glb"), "patient-violet.glb");
for (const file of await readdir(join(assets, "scenes"))) {
  if (/^[a-z-]+\.webp$/.test(file))
    await put(join(assets, "scenes", file), file);
}
assert.equal(Object.keys(files).length, 23);
const compiled = join(web, "dist/assets");
const base = (await readdir(compiled)).find((file) =>
  /^index-.+\.css$/.test(file),
);
assert(base, "Build apps/web first");
const css = await readFile(join(compiled, base), "utf8");
const [bundle] = await build({
  root: dir,
  configFile: false,
  publicDir: false,
  logLevel: "warn",
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
    EXAMPLE_LINE: JSON.stringify(line),
  },
  plugins: [
    {
      name: "preview-media",
      enforce: "pre",
      resolveId(path, importer) {
        if (path === "./assets" && importer?.includes("/patient-avatar/"))
          return join(dir, "assets.ts");
        if (path === "./speechWorker.ts?worker")
          return this.resolve("./speechWorker.ts?worker&inline", importer);
      },
    },
  ],
  build: {
    lib: {
      entry: join(dir, "main.tsx"),
      name: "StudioPreview",
      formats: ["iife"],
    },
    write: false,
    assetsInlineLimit: Infinity,
    rolldownOptions: { output: { codeSplitting: false } },
  },
});
const js = bundle.output.filter((f) => f.type === "chunk");
assert.equal(js.length, 1);
assert(
  !js[0].code.includes("/avatars/"),
  "The preview must embed every model and scene asset",
);
const styles = bundle.output
  .filter((f) => f.fileName.endsWith(".css"))
  .map((f) => f.source);
assert(styles.length);
const html = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src blob:; media-src blob:; img-src data: blob:; connect-src blob:; base-uri 'none'; form-action 'none'">
<title>Therapy Studio · Scene preview</title>
<style>${css}\n${styles.join("\n")}</style>
</head><body>
<div id="root"><noscript>Open this file in a browser with JavaScript enabled.</noscript></div>
<script type="application/json" id="files">${JSON.stringify(files)}</script>
<script>${js[0].code.replace(/<\/script/gi, "<\\/script")}</script>
</body></html>`;
await writeFile(dest, html);
console.log(dest, Buffer.byteLength(html));
