// Browser smoke on a real local server, so the Cookie header is the one the browser really sends (Review 23).
// 1. the typed bodyweight and the exercise map never leave the browser; 2. a lost save answer is not reported as "nothing changed".
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { sampleWorkouts } from "../../src/demo/sampleLifter.ts";
const { chromium } = createRequire(import.meta.url)("playwright");
const root = new URL("../../public/", import.meta.url), ws = sampleWorkouts(new Date());
const types = { html: "text/html", css: "text/css", js: "text/javascript", svg: "image/svg+xml", png: "image/png", woff2: "font/woff2" };
let seen = [], created = 0, mode = "504", fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const srv = createServer((q, r) => {
  const u = new URL(q.url, "http://localhost"); seen.push({ path: u.pathname, cookie: q.headers.cookie ?? "" });
  const j = (o, s = 200) => { r.writeHead(s, { "content-type": "application/json" }); r.end(JSON.stringify(o)); };
  if (u.pathname === "/auth/session") return j({ connected: true, username: "priv" });
  if (u.pathname === "/auth/disconnect") return j({ connected: false });
  if (u.pathname === "/api/v1/user/info") return j({ data: { weight_unit: "kg" } });
  if (u.pathname === "/api/v1/exercise_templates") return j({ page: 1, page_count: 1, exercise_templates: [] });
  if (u.pathname === "/api/v1/workouts/events") return j({ page: 1, page_count: 1, events: [] });
  if (u.pathname === "/api/v1/workouts") return j({ page: 1, page_count: 1, workouts: ws });
  if (u.pathname === "/api/v1/routines") { created++; q.resume(); return mode === "drop" ? q.socket.destroy() : j({ error: "hevy_unreachable" }, Number(mode)); }
  const path = u.pathname.endsWith("/") ? u.pathname + "index.html" : u.pathname;
  try { const body = readFileSync(new URL("." + path, root)); r.writeHead(200, { "content-type": types[path.split(".").pop()] ?? "application/octet-stream" }); r.end(body); }
  catch { r.writeHead(404); r.end("nf"); }
});
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const O = `http://127.0.0.1:${srv.address().port}`, leaks = () => seen.filter((s) => /oc_(pref|map)/.test(s.cookie)).map((s) => s.path);
const b = await chromium.launch(), cx = await b.newContext({ viewport: { width: 390, height: 900 } }), p = await cx.newPage();
await cx.addInitScript(() => localStorage.setItem("oc_seen_welcome", "1"));
// A visitor of the earlier version still has the cookies.
const enc = (o) => encodeURIComponent(JSON.stringify(o));
await cx.addCookies([{ name: "oc_pref", value: enc({ sex: "women", bw: 71.3 }), url: O }, { name: "oc_map", value: enc({ X1: "snatch" }), url: O }]);
await p.goto(O + "/app/?view=sinclair"); await p.waitForSelector(".sform", { state: "attached" });
ok(leaks().length > 0, "control: this server does see an old settings cookie on the first request");
ok(await p.evaluate(() => JSON.parse(localStorage.getItem("oc_pref")).bw === 71.3 && localStorage.getItem("oc_map").includes("snatch") && !document.cookie), "old cookies moved to local storage and deleted");
seen = [];
await p.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
await p.fill("#bw", "72.4"); await p.press("#bw", "Tab");
await p.waitForFunction(() => JSON.parse(localStorage.getItem("oc_pref")).bw === 72.4);
for (const v of ["weak", "zones", "sinclair", "session"]) { await p.goto(`${O}/app/?view=${v}`); await p.waitForLoadState("networkidle"); }
await p.goto(O + "/privacy/"); await p.waitForLoadState("networkidle");
ok(seen.length > 20 && leaks().length === 0, `typed bodyweight and map in none of ${seen.length} requests ${JSON.stringify(leaks().slice(0, 3))}`);
await p.goto(O + "/app/?view=sinclair"); await p.waitForSelector("#bw", { state: "attached" });
ok((await p.inputValue("#bw")) === "72.4", "typed bodyweight still there after moving between pages");
for (mode of ["504", "502", "drop"]) {
  const n = created; await p.goto(O + "/app/?view=session"); await p.waitForSelector("#save:not([disabled])"); await p.click("#save"); await p.waitForSelector('#savemsg[role="alert"]');
  const t = await p.textContent("#savemsg");
  ok(created > n && /could not confirm/.test(t) && !/Nothing was changed/.test(t) && (await p.getAttribute("#savemsg a", "href")) === "https://hevy.com/routines", `answer lost (${mode}): says unconfirmed, links to the routines (${created - n} sent)`);
}
await p.screenshot({ path: "/tmp/claude-0/unsure390.png", fullPage: true });
await p.click("#disc"); await p.waitForURL(/connect=disconnected/);
ok(await p.evaluate(() => !localStorage.getItem("oc_pref") && !localStorage.getItem("oc_map") && !document.cookie), "disconnect deletes the bodyweight and the map");
await b.close(); srv.close(); srv.closeAllConnections?.(); console.log(fails ? `${fails} FAILED` : "ALL PASS"); process.exit(fails ? 1 : 0);
