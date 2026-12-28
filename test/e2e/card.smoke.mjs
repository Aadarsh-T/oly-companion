// "Save as image": for every verdict the app can give, the picture must keep every word of the verdict, draw the ratio behind it, and keep all text
// inside the board and clear of the sticker. The real card.ts is bundled and run in Chromium with the live fonts; every fillText call is recorded.
// Usage: node test/e2e/card.smoke.mjs   (SHOT=dir also saves the pictures)
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { build } from "esbuild";
import { headlineFor, weakLinkModel } from "../../src/core/weaklink.ts";
const { chromium } = createRequire(import.meta.url)("playwright");
const root = new URL("../../public/", import.meta.url), END = new Date("2026-12-20T20:00:00Z");
const NAMES = { snatch: "Snatch", cj: "Clean and Jerk", clean: "Clean", fs: "Front Squat", bs: "Squat (Barbell)" };
const log = (kg) => Object.entries(kg).map(([k, v], i) => ({ id: String(i), title: k, start_time: "2026-12-01T10:00:00Z",
  exercises: [{ index: 0, title: NAMES[k], exercise_template_id: "x", sets: [{ index: 0, type: "normal", weight_kg: v, reps: 1 }] }] }));
// One case for each different verdict wording (numbers ignored) number of bars and ratio yes or no, found on a grid of possible logs.
const cases = new Map();
const add = (kg) => { const m = weakLinkModel(log(kg), END), k = `${m.verdict.replace(/[\d.]+/g, "#")}|${m.bests.filter((b) => ["snatch", "cleanJerk"].includes(b.lift)).length}|${m.ratios.some((r) => r.value !== null)}`; if (!cases.has(k)) cases.set(k, m); };
const opt = (a) => [undefined, ...a];
for (const snatch of opt([70, 77.8, 80, 83.2, 84, 90])) for (const clean of opt([95, 100, 110])) for (const fs of opt([100, 112, 116, 118, 130])) for (const bs of opt([110, 124, 126, 130, 134, 136, 160]))
  for (const cj of opt([100])) add(Object.fromEntries(Object.entries({ snatch, cj, clean, fs, bs }).filter(([, v]) => v)));
const js = (await build({ entryPoints: [new URL("../../src/ui/card.ts", import.meta.url).pathname], bundle: true, write: false, format: "iife", globalName: "card", target: "es2022" })).outputFiles[0].text;
const b = await chromium.launch(), p = await b.newPage();
const types = { css: "text/css", woff2: "font/woff2" };
await p.route("http://oc.test/**", (r) => { const f = new URL(r.request().url()).pathname;
  return f === "/" ? r.fulfill({ contentType: "text/html", body: '<link rel="stylesheet" href="/styles.css">' }) : r.fulfill({ contentType: types[f.split(".").pop()], body: readFileSync(new URL("." + f, root)) }); });
await p.goto("http://oc.test/"); await p.addScriptTag({ content: js });
let fails = 0, n = 0; const limiters = new Set();
for (const m of cases.values()) for (const sticker of [null, { big: "82", small: "snatch best", ring: "#E0312B" }]) {
  const li = m.ratios.findIndex((r) => !r.def.context && m.limiter && r.status !== "in" && (r.status === "low" ? r.def.lowMeans : r.def.highMeans) === m.limiter);
  const r = await p.evaluate(async ({ m, sticker, headline, li, shot }) => {
    const T = [], P = CanvasRenderingContext2D.prototype, orig = P.fillText;
    P.fillText = function (t, x, y) { const q = this.measureText(t), M = this.getTransform(), px = M.e + x; T.push({ t, l: px - q.actualBoundingBoxLeft, r: px + q.actualBoundingBoxRight, top: M.f + y - q.actualBoundingBoxAscent, bot: M.f + y + q.actualBoundingBoxDescent, font: this.font, turned: M.b !== 0 }); return orig.apply(this, arguments); };
    const cv = await card.drawCard(m, { w: String, unit: "kg", day: String, isLimiter: (i) => i === li, headline, lifter: "Me", sticker: sticker ?? undefined });
    P.fillText = orig;
    return { T, fonts: document.fonts.check("400 36px 'Bricolage Grotesque'") && document.fonts.check("800 140px 'Big Shoulders Display'"), png: shot ? cv.toDataURL() : null };
  }, { m, sticker, headline: headlineFor(m), li, shot: !!process.env.SHOT });
  const all = r.T.map((x) => x.t).join(" "), bad = [];
  if (!r.fonts) bad.push("live fonts not loaded");
  if (!all.includes(m.verdict)) bad.push("verdict cut");
  if (!all.includes(headlineFor(m).toUpperCase())) bad.push("headline cut");
  const ratio = m.ratios[li >= 0 ? li : m.ratios.findIndex((x) => x.value !== null)];
  if (ratio && !(all.includes(ratio.def.label) && all.includes("Hatched"))) bad.push("ratio missing");
  const board = r.T.filter((x) => !x.turned && !/^From my|^OLY·/.test(x.t));
  for (const x of board) if (x.l < 60 || x.r > 1020 || x.bot > 1210) bad.push(`outside the board: ${x.t}`);
  // sticker: circle at (924, 124), radius 84, its shadow reaches about 96
  if (sticker) for (const x of board) { const dx = Math.max(x.l - 924, 0, 924 - x.r), dy = Math.max(x.top - 124, 0, 124 - x.bot); if (Math.hypot(dx, dy) < 92) bad.push(`under the sticker: ${x.t}`); }
  for (let i = 0; i < board.length; i++) for (let j = 0; j < i; j++) { const a = board[i], c = board[j]; if (a.l < c.r && c.l < a.r && a.top < c.bot && c.top < a.bot) bad.push(`overlap: ${a.t} / ${c.t}`); }
  limiters.add(m.limiter); n++; if (bad.length) fails++;
  const size = r.T.find((x) => m.verdict.startsWith(x.t) && x.t)?.font.match(/(\d+)px/)?.[1];
  console.log(`${bad.length ? "FAIL" : "PASS"} ${headlineFor(m)}${sticker ? " +sticker" : ""}, verdict ${size} px: ${m.verdict.slice(0, 60)}${bad.length ? " -> " + [...new Set(bad)].join("; ") : ""}`);
  if (r.png) writeFileSync(`${process.env.SHOT}/card-${n}.png`, Buffer.from(r.png.split(",")[1], "base64"));
}
await b.close();
for (const l of ["snatch", "cleanJerk", "clean", null]) if (!limiters.has(l)) { console.log("FAIL no case for limiter", l); fails++; }
console.log(`${n} pictures, limiters ${[...limiters].join(", ")}, ${fails} failed`); process.exit(fails ? 1 : 0);
