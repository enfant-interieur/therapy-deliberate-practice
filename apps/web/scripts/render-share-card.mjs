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
    @font-face { font-family: Manrope; font-weight: 200 800; src: url("${await embed("quoti/fonts/manrope.woff2", "font/woff2")}"); }
    @font-face { font-family: Fraunces; font-weight: 100 900; src: url("${await embed("quoti/fonts/fraunces.woff2", "font/woff2")}"); }
    @font-face { font-family: Space; font-weight: 300 700; src: url("${await embed("quoti/fonts/space-grotesk-normal.woff2", "font/woff2")}"); }
    body { margin:0; background:#123e3b; color:#fffaf0; }
    .room { position:absolute; inset:0 0 0 auto; width:625px; height:100%; object-fit:cover; object-position:42% 45%; }
    main { position:absolute; top:66px; left:61px; }
    header { display:flex; align-items:center; gap:15px; font:700 37px/1.04 Space; letter-spacing:-.04em; }
    header img { width:72px; background:#fff8e9; border-radius:24px; padding:7px; }
    span { display:block; color:#ffda9d; }
    h1 { margin:74px 0 0; font:490 68px/1.035 Fraunces; letter-spacing:-.04em; }
    p { font:630 25px/1.35 Manrope; margin:62px 0 0; color:#c0dfcc; letter-spacing:-.022em; }
  </style>
  <img class="room" alt="" src="${await embed("artwork/conversation-1200.webp", "image/webp")}">
  <main>
    <header><img alt="" src="${await embed("quoti/mark.svg", "image/svg+xml")}"><div>Quoti<span>Therapy</span></div></header>
    <h1>What would<br>you say next?</h1>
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
