// Produce one private, offline review file. No server, session, account,
// microphone permission or connection to the practice API is needed.
import { readFile, readdir, writeFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { characters } from "../../../apps/web/src/components/patient-avatar/cast.ts";
import { line } from "../demo-line.mjs";
import { examples, followUps } from "../demo-cast.mjs";
import assert from "node:assert/strict";

const [wav, dest] = process.argv.slice(2);
assert(
  wav && dest,
  "Expected --rehearsal, a WAV file or a bilingual cast folder, then an output HTML path",
);
const dir = fileURLToPath(new URL("./", import.meta.url));
const web = join(dir, "../../../apps/web");
const assets = join(web, "public/avatars");
const files = Object.create(null);
const put = async (path, key) =>
  (files[key] = (await readFile(path)).toString("base64"));
const rehearsal = wav === "--rehearsal";
const castAudio = rehearsal || (await stat(wav)).isDirectory();
if (castAudio) {
  for (const id of characters)
    for (const lang of ["en", "fr"]) {
      const name = id + "-" + lang + (rehearsal ? ".mp3" : ".wav");
      assert(examples[id][lang]?.length);
      if (rehearsal) {
        const next = id + "-" + lang + "-2.mp3";
        assert(followUps[id][lang]?.length);
        await put(join(web, "public/rehearsal", next), next);
      }
      await put(
        join(rehearsal ? join(web, "public/rehearsal") : wav, name),
        name,
      );
    }
} else await put(wav, "narration.wav");
await put(join(web, "public/quoti/mark.webp"), "mark.webp");
for (const person of characters) {
  const id = "patient-" + person + ".glb";
  await put(join(assets, id), id);
  const photo = "characters/" + person + ".webp";
  await put(join(assets, photo), photo);
}
for (const file of await readdir(join(assets, "scenes"))) {
  if (/^[a-z-]+\.webp$/.test(file))
    await put(join(assets, "scenes", file), file);
}
assert.equal(
  Object.keys(files).length,
  1 +
    (castAudio ? characters.length * (rehearsal ? 4 : 2) : 1) +
    characters.length * 2 +
    18 +
    characters.length * 6,
);
const compiled = join(web, "dist/assets");
const base = (await readdir(compiled)).find((file) =>
  /^index-.+\.css$/.test(file),
);
assert(base, "Build apps/web first");
let css = await readFile(join(compiled, base), "utf8");
// The rehearsal also has to work from file:// without access to the site.
const fonts = new Set(
  Array.from(
    css.matchAll(/\/quoti\/fonts\/([a-z-]+\.woff2)/g),
    (match) => match[1],
  ),
);
assert(fonts.size > 0, "Expected self-hosted Quoti fonts");
for (const name of fonts) {
  const data = await readFile(join(web, "public/quoti/fonts", name));
  css = css.replaceAll(
    "/quoti/fonts/" + name,
    "data:font/woff2;base64," + data.toString("base64"),
  );
}
assert(!css.includes("/quoti/fonts/"), "A preview font was not bundled");
const [bundle] = await build({
  root: dir,
  configFile: false,
  publicDir: false,
  logLevel: "warn",
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
    EXAMPLE_LINE: JSON.stringify(line),
    EXAMPLE_CAST: JSON.stringify(castAudio ? examples : null),
  },
  plugins: [
    {
      name: "preview-media",
      enforce: "pre",
      resolveId(path, importer) {
        if (
          (path === "./assets" && importer?.includes("/patient-avatar/")) ||
          (rehearsal &&
            path === "../../components/patient-avatar/assets" &&
            importer?.endsWith("/useRehearsalVoice.ts"))
        )
          return join(dir, "assets.ts");
        if (path === "./speechWorker.ts?worker")
          return this.resolve("./speechWorker.ts?worker&inline", importer);
      },
    },
  ],
  build: {
    lib: {
      entry: join(dir, rehearsal ? "rehearsal.tsx" : "main.tsx"),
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
<html lang="en" data-theme="night"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src blob:; media-src blob:; img-src data: blob:; font-src data:; connect-src blob:; base-uri 'none'; form-action 'none'">
<title>Quoti Therapy · ${rehearsal ? "3D rehearsal" : "Scene preview"}</title>
<style>${css}\n${styles.join("\n")}</style>
</head><body>
<div id="root"><noscript>Open this file in a browser with JavaScript enabled.</noscript></div>
<script type="application/json" id="files">${JSON.stringify(files)}</script>
<script>${js[0].code.replace(/<\/script/gi, "<\\/script")}</script>
</body></html>`;
await writeFile(dest, html);
console.log(dest, Buffer.byteLength(html));
