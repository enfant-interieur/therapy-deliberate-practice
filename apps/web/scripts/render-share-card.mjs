// Regenerate the static link preview with the app's local artwork and fonts.
// From the repository root run node apps/web/scripts/render-share-card.mjs.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const asset = (name) => new URL("../public/" + name, import.meta.url);
const embed = async (name, type) =>
  "data:" +
  type +
  ";base64," +
  (await readFile(asset(name))).toString("base64");

const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
  });
  await page.setContent(`<!doctype html>
  <html lang="en"><meta charset="utf-8">
  <style>
    @font-face { font-family: Newsreader; font-weight: 200 800; src: url("${await embed("quoti/fonts/newsreader-normal.woff2", "font/woff2")}"); }
    @font-face { font-family: Newsreader; font-style: italic; font-weight: 200 800; src: url("${await embed("quoti/fonts/newsreader-italic.woff2", "font/woff2")}"); }
    @font-face { font-family: Space; font-weight: 300 700; src: url("${await embed("quoti/fonts/space-grotesk-normal.woff2", "font/woff2")}"); }
    body { margin:0; background:#f1ebfa; color:#2a203c; }
    .room { position:absolute; z-index:-1; height:100%; top:0; right:-106px; mask-image:linear-gradient(107deg, transparent 34%, #0003 43%, black 55%); }
    main { position:absolute; top:97px; left:67px; }
    header { display:flex; align-items:center; gap:10px; font:700 44px/1 Space; letter-spacing:-.053em; }
    header img { width:78px; }
    span { color:#674199; margin-left:.065em }
    h1 { margin:69px 0 0; font:570 68px/1 Newsreader; letter-spacing:-.054em; }
    em { display:block; color:#674199; font-weight:500; font-size:86px; letter-spacing:-.046em; }
    p { font:540 23px/1.35 Space; margin:43px 0 0; color:#433c50; letter-spacing:-.025em; }
  </style>
  <img class="room" alt="" src="${await embed("artwork/open-shelter-quoti-1600.webp", "image/webp")}">
  <main>
    <header><img alt="" src="${await embed("quoti/mark.svg", "image/svg+xml")}"><div>Quoti<span>Therapy</span></div></header>
    <h1>What would you <em>say next?</em></h1>
    <p>Deliberate practice for therapists</p>
  </main></html>`);
  await page.evaluate(async () => {
    const { document } = globalThis;
    await Promise.all([
      document.fonts.ready,
      ...Array.from(document.images, (image) => image.decode()),
    ]);
    if (Array.from(document.fonts).some((font) => font.status !== "loaded"))
      throw new Error("Missing typeface");
  });
  await page.screenshot({
    path: fileURLToPath(asset("quoti/share.jpg")),
    type: "jpeg",
    quality: 91,
  });
} finally {
  await browser.close();
}
