// Browser smoke of a long, messy history (4 years, ~770 workouts, ~77 pages at 250 ms each), Hevy mocked; kg user, reduced motion.
// Checks: loads, cache fits, warm-up/missed/null sets never count as bests, no errors or overflow on any tab at 390 and 1280.
// Usage: npm run build && node test/e2e/long.smoke.mjs  (needs Playwright + Chromium)
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { sampleWorkouts } from "../../src/demo/sampleLifter.ts";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const root = new URL("../../public/", import.meta.url);
const sec = Object.fromEntries([...readFileSync(new URL("_headers", root), "utf8").matchAll(/^ {2}([\w-]+): (.+)$/gm)].map((m) => [m[1], m[2]])); // same headers as live
let ws = [];
for (let k = 0; k < 13; k++) { const end = new Date(Date.now() - k * 16 * 7 * 864e5); const part = sampleWorkouts(end, 1000 + k);
  part.forEach((w) => { w.id = `${k}-${w.id}`; w.description = "x".repeat(200); w.exercises.forEach((e) => { e.notes = "cue ".repeat(30); e.superset_id = null;
    e.sets.forEach((s) => { s.rpe = 8; s.distance_meters = null; s.duration_seconds = null; s.custom_metric = null; }); }); });
  ws.push(...part); }
// messy rows
ws[3].exercises.push({ index: 99, title: "Snatch", exercise_template_id: "demo-snatch", sets: [{ index: 0, type: "normal", weight_kg: null, reps: null }, { index: 1, type: "warmup", weight_kg: 300, reps: 1 }, { index: 2, type: "normal", weight_kg: 0, reps: 3 }] });
ws[5].exercises = [];
ws[7].exercises.push({ index: 98, title: "Clean and Jerk", exercise_template_id: "demo-cj", sets: [{ index: 0, type: "failure", weight_kg: 140, reps: 1 }, { index: 1, type: "dropset", weight_kg: 60, reps: 2 }] });
ws.sort((a, b) => Date.parse(b.start_time) - Date.parse(a.start_time));
const PS = 10, pages = Math.ceil(ws.length / PS);
const types = { html: "text/html", css: "text/css", js: "text/javascript", svg: "image/svg+xml", png: "image/png", woff2: "font/woff2" };
const errs = []; let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const b = await chromium.launch();
for (const vw of [390, 1280]) {
const ctx = await b.newContext({ viewport: { width: vw, height: 900 }, reducedMotion: "reduce" });
const p = await ctx.newPage();
p.on("pageerror", (e) => errs.push(vw + " pageerror " + e.message)); p.on("console", (m) => { if (m.type() === "error") errs.push(vw + " console " + m.text()); });
await p.route("http://oc.test/**", async (route) => {
  const u = new URL(route.request().url());
  const j = (o, s = 200) => route.fulfill({ status: s, contentType: "application/json", body: JSON.stringify(o) });
  if (u.pathname === "/auth/session") return j({ connected: true, username: "big" });
  if (u.pathname === "/api/v1/user/info") return j({ data: { username: "big", weight_unit: "kg" } });
  if (u.pathname === "/api/v1/body_measurements") return j({ page: 1, page_count: 1, body_measurements: [] });
  if (u.pathname === "/api/v1/exercise_templates") return j({ page: 1, page_count: 1, exercise_templates: [] });
  if (u.pathname === "/api/v1/workouts/events") return j({ page: 1, page_count: 1, events: [] });
  if (u.pathname === "/api/v1/workouts") { await new Promise((r) => setTimeout(r, 250)); const n = Number(u.searchParams.get("page")); return j({ page: n, page_count: pages, workouts: ws.slice((n - 1) * PS, n * PS) }); }
  let path = u.pathname.endsWith("/") ? u.pathname + "index.html" : u.pathname;
  try { const body = readFileSync(new URL("." + path, root)); return route.fulfill({ status: 200, body, headers: { ...sec, "content-type": types[path.split(".").pop()] ?? "application/octet-stream" } }); }
  catch { return route.fulfill({ status: 404, body: "nf" }); }
});
const t0 = Date.now();
await p.goto("http://oc.test/app/");
await p.waitForSelector("table.ev", { timeout: 120000, state: "attached" });
ok(Date.now() - t0 < 30000, `${vw}: ${ws.length} workouts / ${pages} pages render in ${Date.now() - t0} ms`);
await p.keyboard.press("Escape");
const cache = await p.evaluate(() => (sessionStorage.getItem("oc_ws") || "").length);
ok(cache > 100000, `history copy kept in session storage (${cache} chars)`);
ok(!/\b300\b|\b140\b/.test(await p.textContent("table.ev")), "warm-up 300 and missed 140 not counted as bests");
for (const v of ["zones", "sinclair", "session"]) { const t1 = Date.now(); await p.click(`a.tab[href*="view=${v}"]`); await p.waitForLoadState("networkidle"); await p.waitForTimeout(500);
  const ov = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  ok(!ov && (await p.textContent("main")).length > 200, `${vw} ${v}: renders, no horizontal scroll`); }
await ctx.close(); }
await b.close();
ok(errs.length === 0, `no page/console errors ${JSON.stringify(errs.slice(0, 3))}`);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
