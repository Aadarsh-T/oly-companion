// Browser smoke: Back after Disconnect must not bring the signed-in screens back from the back/forward cache (Review 24).
// Playwright turns that cache off and the headless shell does not restore pages, so this one needs full Chromium and a changed flag.
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { sampleWorkouts } from "../../src/demo/sampleLifter.ts";
const { chromium } = createRequire(import.meta.url)("playwright");
const root = new URL("../../public/", import.meta.url), ws = sampleWorkouts(new Date());
const types = { html: "text/html", css: "text/css", js: "text/javascript", svg: "image/svg+xml", png: "image/png", woff2: "font/woff2" };
let on = true, fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const srv = createServer((q, r) => {
  const u = new URL(q.url, "http://localhost"), j = (o, s = 200) => { r.writeHead(s, { "content-type": "application/json" }); r.end(JSON.stringify(o)); };
  if (u.pathname === "/auth/session") return j(on ? { connected: true, username: "backtest" } : { connected: false });
  if (u.pathname === "/auth/disconnect") { on = false; return j({ connected: false }); }
  if (u.pathname === "/api/v1/user/info") return j({ data: { weight_unit: "kg" } });
  if (u.pathname === "/api/v1/exercise_templates") return j({ page: 1, page_count: 1, exercise_templates: [] });
  if (u.pathname === "/api/v1/workouts/events") return j({ page: 1, page_count: 1, events: [] });
  if (u.pathname === "/api/v1/workouts") return j({ page: 1, page_count: 1, workouts: ws });
  const path = u.pathname.endsWith("/") ? u.pathname + "index.html" : u.pathname;
  try { const body = readFileSync(new URL("." + path, root)); r.writeHead(200, { "content-type": types[path.split(".").pop()] ?? "application/octet-stream" }); r.end(body); }
  catch { r.writeHead(404); r.end("nf"); }
});
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const O = `http://127.0.0.1:${srv.address().port}`;
const b = await chromium.launch({ channel: "chromium", ignoreDefaultArgs: ["--disable-back-forward-cache"] });
const cx = await b.newContext({ viewport: { width: 390, height: 900 } });
await cx.addInitScript(() => { localStorage.setItem("oc_seen_welcome", "1"); addEventListener("pageshow", (e) => { if (e.persisted) window.__restored = true; }); });
const p = await cx.newPage(), back = async () => { await p.goBack({ waitUntil: "commit" }).catch(() => {}); await p.waitForTimeout(1500); };
// Control: this browser does restore a plain page.
await p.goto(O + "/terms/"); await p.goto(O + "/privacy/"); await back();
ok(p.url() === O + "/terms/" && await p.evaluate(() => window.__restored === true), "control: Back restores a plain page from the cache");
for (const v of ["sinclair", "weak"]) {
  on = true; await p.goto(`${O}/app/?view=${v}`); await p.waitForSelector("#disc", { state: "visible" }); await p.waitForLoadState("networkidle");
  if (v === "sinclair") { await p.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true))); await p.fill("#bw", "72.4"); await p.press("#bw", "Tab"); }
  await p.click("#disc"); await p.waitForURL(/connect=disconnected/); await p.waitForLoadState("load"); await back();
  const t = await p.evaluate(() => ({ url: location.pathname + location.search, user: document.body.innerText.includes("backtest"), disc: !!document.getElementById("disc")?.offsetParent, bw: document.getElementById("bw")?.value ?? "" }));
  ok(/connect=signin/.test(t.url) && !t.user && !t.disc && !t.bw, `${v}: Back after Disconnect shows no signed-in screen ${JSON.stringify(t)}`);
}
// Still signed in: Back into the app must work.
on = true; await p.goto(O + "/app/?view=weak"); await p.waitForSelector("#disc", { state: "visible" }); await p.goto(O + "/terms/"); await back();
ok(/^\/app\//.test(new URL(p.url()).pathname) && await p.isVisible("#disc") && await p.isVisible("body"), "still signed in: Back into the app shows the app");
await b.close(); srv.close(); srv.closeAllConnections?.(); console.log(fails ? `${fails} FAILED` : "ALL PASS"); process.exit(fails ? 1 : 0);
