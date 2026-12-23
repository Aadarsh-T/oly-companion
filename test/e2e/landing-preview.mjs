// Regenerates the landing screenshot band (public/img/weak-link-sample*.png) from the demo board. Usage: npm run build && node test/e2e/landing-preview.mjs
import { createRequire } from "node:module"; import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const root = new URL("../../public/", import.meta.url);
const types = { html: "text/html", css: "text/css", js: "text/javascript", svg: "image/svg+xml", png: "image/png", woff2: "font/woff2" };
const img = new URL("../../public/img/", import.meta.url).pathname;
const b = await chromium.launch();
for (const [w, h, file, scale] of [[1088, 600, "weak-link-sample.png", 1], [390, 640, "weak-link-sample-phone.png", 2]]) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale, reducedMotion: "reduce" });
  await p.addInitScript(() => { try { localStorage.setItem("oc_seen_welcome", "1"); } catch {} });
  await p.route("http://oc.test/**", async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname.startsWith("/auth/")) return route.fulfill({ status: 200, contentType: "application/json", body: '{"connected":false}' });
    let path = u.pathname.endsWith("/") ? u.pathname + "index.html" : u.pathname;
    try { return route.fulfill({ status: 200, body: readFileSync(new URL("." + path, root)), contentType: types[path.split(".").pop()] }); } catch { return route.fulfill({ status: 404, body: "" }); }
  });
  await p.goto("http://oc.test/app/?demo=1"); await p.waitForTimeout(1200);
  if (await p.$("dialog[open]")) { await p.keyboard.press("Escape"); await p.waitForTimeout(300); }
  // a picture must not look clickable; polish 4: the landing hero already shows the 82 kg bar, so the preview shows the verdict
  // with the two key ratio rows in place of the bars (rows moved into the board for the picture only).
  await p.addStyleTag({ content: ".board .segs, .board a, .board button, .board .bars, .board details { display: none !important; } .board .rows { align-self: center; }" });
  await p.evaluate(() => { const h = document.querySelector(".board-hero"), r = document.querySelector(".rows"); if (h && r) h.appendChild(r); });
  const el = await p.$(".board"); await el.screenshot({ path: img + file });
  const bb = await el.boundingBox(); console.log(file, Math.round(bb.width), Math.round(bb.height));
}
await b.close();
