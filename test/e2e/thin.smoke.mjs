// Browser smoke of thin accounts with Hevy mocked: 0 workouts, 1 workout without Olympic lifts, 1 snatch only.
// Every screen must render a hand-written message, throw no page errors and keep no horizontal scroll at 375.
// Usage: npm run build && node test/e2e/thin.smoke.mjs
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const root = new URL("../../public/", import.meta.url);
const sec = Object.fromEntries([...readFileSync(new URL("_headers", root), "utf8").matchAll(/^ {2}([\w-]+): (.+)$/gm)].map((m) => [m[1], m[2]])); // same headers as live
const types = { html: "text/html", css: "text/css", js: "text/javascript", svg: "image/svg+xml", png: "image/png", woff2: "font/woff2" };
const now = new Date().toISOString();
const wk = (title, sets) => ({ id: "w1", title: "Monday", start_time: now, exercises: [{ index: 0, title, exercise_template_id: "T", sets }] });
const CASES = {
  empty: [],
  benchOnly: [wk("Bench Press (Barbell)", [{ index: 0, type: "normal", weight_kg: 80, reps: 5 }])],
  squatOnly: [wk("Squat (Barbell)", [{ index: 0, type: "normal", weight_kg: 100, reps: 1 }])],
  oneSnatch: [wk("Snatch", [{ index: 0, type: "warmup", weight_kg: 40, reps: 2 }, { index: 1, type: "normal", weight_kg: 70, reps: 1 }])],
};
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const b = await chromium.launch();
for (const [name, ws] of Object.entries(CASES)) {
  const p = await b.newPage({ viewport: { width: 375, height: 800 } });
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  const guest = name !== "oneSnatch"; // no Olympic lifts: sample screens in place, and no welcome dialog even on a first visit
  if (!guest) await p.addInitScript(() => { try { localStorage.setItem("oc_seen_welcome", "1"); } catch {} });
  await p.route("http://oc.test/**", async (route) => {
    const u = new URL(route.request().url());
    const j = (o, s = 200) => route.fulfill({ status: s, contentType: "application/json", body: JSON.stringify(o) });
    if (u.pathname === "/auth/session") return j({ connected: true, username: "thin_" + name });
    if (u.pathname === "/api/v1/user/info") return j({ data: { username: "thin", weight_unit: "kg" } });
    if (u.pathname === "/api/v1/workouts") return j({ page: 1, page_count: ws.length ? 1 : 0, workouts: ws });
    const path = u.pathname.endsWith("/") ? u.pathname + "index.html" : u.pathname;
    try { return route.fulfill({ status: 200, body: readFileSync(new URL("." + path, root)), headers: { ...sec, "content-type": types[path.split(".").pop()] ?? "application/octet-stream" } }); }
    catch { return route.fulfill({ status: 404, body: "nf" }); }
  });
  for (const view of ["weak", "zones", "sinclair", "session"]) {
    await p.goto(`http://oc.test/app/?view=${view}`);
    await p.waitForFunction(() => { const m = document.querySelector("main"); return m && !m.getAttribute("aria-busy") && m.textContent.trim().length > 40 && !m.querySelector(".skel"); }, null, { timeout: 30000 }).catch(() => null);
    if (view === "sinclair" && await p.$('input[value="men"]')) { await p.check('input[value="men"]'); await p.waitForTimeout(200); }
    const t = (await p.textContent("main")).replace(/\s+/g, " ").trim();
    if (process.env.DUMP) console.log("TEXT", name, view, t.slice(0, 600));
    if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/thin-${name}-${view}.png`, fullPage: true });
    ok(t.length > 40 && !/undefined|NaN|null|Infinity/.test(t), `${name}/${view}: readable (${t.slice(0, 90)}...)`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}/${view}: no horizontal scroll at 375`);
    if (guest) {
      ok(/synthetic data, not yours/.test(t) && !(await p.$("#demobar")) && !(await p.$('main a[href="/auth/start"]')), `${name}/${view}: labelled sample in place, no "connect" prompt`);
      ok(!(await p.$("dialog[open]")), `${name}/${view}: no welcome dialog`);
      if (view === "weak") {
        await p.waitForTimeout(700);
        ok(/Sample: new best this week/.test(t) && !(await p.evaluate(() => localStorage.getItem("oc_demo_burst"))), `${name}/weak: sample best is labelled as sample, no confetti`);
        ok(await p.evaluate(() => { const c = getComputedStyle(document.querySelector(".guest")); return c.borderLeftWidth === c.borderTopWidth && c.borderLeftColor === c.borderTopColor; }), `${name}/weak: the note has one even border`);
      }
      ok(/clean of about 74 to 80 kg/.test(t) === (name === "squatOnly" && view === "weak"), `${name}/${view}: squat estimate only on Weak link, only with a squat in the log`);
    } else ok(!/synthetic data, not yours/.test(t), `${name}/${view}: own data, no sample`);
  }
  if (name === "benchOnly") {
    await p.goto("http://oc.test/app/?view=weak&own=1"); await p.waitForSelector(".mapbox");
    const t = await p.textContent("main");
    ok(/Not enough data yet/.test(t) && !/synthetic data, not yours/.test(t), "benchOnly: own log one click away, with the mapping table");
    ok((await p.getAttribute('a.tab[href*="view=zones"]', "href")).includes("own=1"), "benchOnly: tabs stay on the own log");
  }
  ok(errs.length === 0, `${name}: no page errors ${errs.join("; ")}`);
  await p.close();
}
await b.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
