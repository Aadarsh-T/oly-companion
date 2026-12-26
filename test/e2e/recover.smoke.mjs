// Expired token on save, lifts missing from the log, failed disconnect (REVIEW-OPUS56.md H4, H9, H10). Hevy is mocked.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { sampleWorkouts } from "../../src/demo/sampleLifter.ts";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const root = new URL("../../public/", import.meta.url);
const sec = Object.fromEntries([...readFileSync(new URL("_headers", root), "utf8").matchAll(/^ {2}([\w-]+): (.+)$/gm)].map((m) => [m[1], m[2]])); // same headers as live
const ws = sampleWorkouts(new Date()).slice(0, 40); // no pulls and no jerks in this log
ws.forEach((w) => { w.exercises = w.exercises.filter((e) => !/pull|^jerk|(push|split|power) jerk/i.test(e.title)); });
const types = { html: "text/html", css: "text/css", js: "text/javascript", svg: "image/svg+xml", png: "image/png", woff2: "font/woff2" };
let gone = false, tplReads = 0, revoked = false, expired = false, posts = [], sessions = 0, discFail = true, fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const b = await chromium.launch(); const cx = await b.newContext({ viewport: { width: 390, height: 900 } }); const p = await cx.newPage();
await cx.route("http://oc.test/**", async (route) => {
  const u = new URL(route.request().url()), j = (o, s = 200) => route.fulfill({ status: s, contentType: "application/json", body: JSON.stringify(o) });
  if (u.pathname === "/auth/session") { sessions++; expired = false; if (gone) return j({ connected: false }); return j({ connected: true, username: "rec" }); }
  if (u.pathname === "/auth/disconnect") { if (discFail) return j({}, 503); gone = true; return j({ connected: false }); }
  if (u.pathname.startsWith("/api/") && revoked) return j({ error: "unauthorized" }, 401);
  if (u.pathname.startsWith("/api/") && expired) { if (u.pathname.endsWith("/routines")) posts.push(401); return j({ error: "expired" }, 401); }
  if (u.pathname === "/api/v1/user/info") return j({ data: { weight_unit: "kg" } });
  if (u.pathname === "/api/v1/exercise_templates") return tplReads++, j({ page: 1, page_count: 1, exercise_templates: ["Snatch Pull", "Clean Pull", "Jerk", "Snatch"].map((title) => ({ id: "tpl-" + title, title, is_custom: false })) });
  if (u.pathname === "/api/v1/routines") { posts.push(JSON.parse(route.request().postData())); return j({ routine: [{}] }, 201); }
  if (u.pathname === "/api/v1/workouts") return j({ page: 1, page_count: 1, workouts: ws });
  const path = u.pathname.endsWith("/") ? u.pathname + "index.html" : u.pathname;
  try { return route.fulfill({ status: 200, body: readFileSync(new URL("." + path, root)), headers: { ...sec, "content-type": types[path.split(".").pop()] ?? "application/octet-stream" } }); }
  catch { return route.fulfill({ status: 404, body: "nf" }); }
});
await cx.addInitScript(() => { if (location.pathname.startsWith("/app")) localStorage.setItem("oc_seen_welcome", "1"); });
await p.goto("http://oc.test/app/?view=session"); await p.waitForSelector("#save:not([disabled])");
ok(!/will not be saved/.test(await p.textContent("main")), "no lift is announced as left out");
expired = true; await p.click("#save"); await p.waitForSelector('[role="status"]');
const names = posts[1]?.routine?.exercises?.map((e) => e.exercise_template_id) ?? [];
ok(posts.length === 2 && posts[0] === 401 && sessions === 2, "expired token: one refresh, one retry, saved");
ok(names.length === 3 && names.includes("tpl-Snatch Pull"), "all 3 lifts saved, the pull with Hevy's own template id " + JSON.stringify(names));
await p.click("#disc"); await p.waitForSelector("#discerr");
ok(!(await p.isDisabled("#disc")) && await p.evaluate(() => !!sessionStorage.getItem("oc_ws")), "failed disconnect says so and stays connected");
await p.goto("http://oc.test/app/?view=session"); await p.waitForSelector("#save:not([disabled])");
ok(tplReads === 1, `Hevy's exercise list is read once per tab (${tplReads})`);
const seed = () => p.evaluate(() => { document.cookie = "oc_pref=x; Path=/"; for (const k of ["oc_stickers:rec", "oc_sinclair_high:rec:men", "oc_bar"]) localStorage.setItem(k, "1"); });
const left = (pg) => pg.evaluate(() => [sessionStorage.length, Object.keys(localStorage).filter((k) => /^oc_/.test(k)).sort().join(), document.cookie.includes("oc_pref")]);
await seed();
const p0 = await cx.newPage(); await p0.goto("http://oc.test/app/?view=weak"); await p0.waitForSelector("#h-weak");
revoked = true; await p.goto("http://oc.test/app/"); await p.waitForURL(/connect=expired/);
await p0.waitForURL(/connect=/, { timeout: 5000 }).catch(() => null);
ok(/connect=expired/.test(p0.url()), "access ended in one tab: the other tab says the session ended, not that someone pressed Disconnect " + p0.url());
await p0.close();
const r1 = await left(p);
ok(r1[0] === 0 && !/stickers|sinclair|last_seen|tabs/.test(r1[1]) && /oc_bar/.test(r1[1]), "access removed in Hevy: Hevy data cleared, plain settings kept " + JSON.stringify(r1));
revoked = false; await p.goto("http://oc.test/app/?view=weak"); await p.waitForSelector("#h-weak"); await seed();
const p2 = await cx.newPage(); await p2.goto("http://oc.test/app/?view=weak"); await p2.waitForSelector("#h-weak");
discFail = false; await p.click("#disc"); await p.waitForURL(/connect=disconnected/);
ok(await p.evaluate(() => !sessionStorage.getItem("oc_ws")), "second try disconnects and clears the copy");
const r2 = await left(p); ok(r2[0] === 0 && r2[1] === "" && !r2[2], "disconnect deletes every setting and the typed bodyweight too " + JSON.stringify(r2));
await p2.waitForURL(/connect=disconnected/, { timeout: 5000 }).catch(() => null);
ok(/disconnected/.test(p2.url()) && (await left(p2))[0] === 0, "the other open tab drops its copy and leaves the app");
await b.close(); console.log(fails ? `${fails} FAILED` : "ALL PASS"); process.exit(fails ? 1 : 0);
