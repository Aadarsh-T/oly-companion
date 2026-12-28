// Browser smoke of the signed-in path with Hevy mocked (no network): lb user, 2+ pages, one 429, disconnect.
// Usage: npm run build && node --experimental-strip-types test/e2e/signedin.smoke.mjs  (needs Playwright + Chromium)
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { sampleWorkouts } from "../../src/demo/sampleLifter.ts";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const root = new URL("../../public/", import.meta.url);
const sec = Object.fromEntries([...readFileSync(new URL("_headers", root), "utf8").matchAll(/^ {2}([\w-]+): (.+)$/gm)].map((m) => [m[1], m[2]])); // same headers as live
const ws = sampleWorkouts(new Date());
// One custom exercise with a name the rules do not know, in the newest workout (101.3 kg x 1 = 223.3 lb; demo loads are whole kilos so this value is unique).
{ const w0 = [...ws].sort((a, b) => Date.parse(b.start_time) - Date.parse(a.start_time))[0];
  w0.exercises.push({ index: w0.exercises.length, title: "Comp lift (block)", exercise_template_id: "CUSTOM1",
    sets: [{ index: 0, type: "normal", weight_kg: 101.3, reps: 1 }] }); }
const PS = 10, pages = Math.ceil(ws.length / PS);
const types = { html: "text/html", css: "text/css", js: "text/javascript", svg: "image/svg+xml", png: "image/png", woff2: "font/woff2" };
let posted = null, posts = 0;
let saw429 = false, disconnected = false, fails = 0, pageReads = 0, eventReads = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 390, height: 900 } });
await p.route("http://oc.test/**", async (route) => {
  const u = new URL(route.request().url());
  const j = (o, s = 200) => route.fulfill({ status: s, contentType: "application/json", body: JSON.stringify(o) });
  if (u.pathname === "/auth/session") return j(disconnected ? { connected: false } : { connected: true, username: "lifter_lb" });
  if (u.pathname === "/auth/disconnect") { disconnected = true; return j({ connected: false }); }
  if (u.pathname === "/api/v1/user/info") return j({ data: { username: "lifter_lb", weight_unit: "lbs" } });
  if (u.pathname === "/api/v1/routines" && route.request().method() === "POST") {
    posted = { csrf: route.request().headers()["x-oc"], body: JSON.parse(route.request().postData() || "{}") };
    return posts++ === 0 ? j({ error: "routine-limit-exceeded" }, 403) : j({ routine: [{ id: "r1" }] }, 201);
  }
  if (u.pathname === "/api/v1/body_measurements") return j({ page: 1, page_count: 1, body_measurements: [{ date: new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10), weight_kg: 79.4 }] });
  if (u.pathname === "/api/v1/exercise_templates") return j({ page: 1, page_count: 1, exercise_templates: ["Snatch", "Snatch Pull", "Clean and Jerk", "Split Jerk", "Clean Pull", "Front Squat", "Squat (Barbell)"].map((title) => ({ id: "tpl-" + title, title, is_custom: false })) });
  if (u.pathname === "/api/v1/workouts/events") { eventReads++; return j({ page: 1, page_count: 1, events: [] }); }
  if (u.pathname === "/api/v1/workouts") {
    pageReads++;
    const n = Number(u.searchParams.get("page"));
    if (n === 2 && !saw429) { saw429 = true; return route.fulfill({ status: 429, body: "" }); }
    return j({ page: n, page_count: pages, workouts: ws.slice((n - 1) * PS, n * PS) });
  }
  let path = u.pathname.endsWith("/") ? u.pathname + "index.html" : u.pathname;
  try { const body = readFileSync(new URL("." + path, root)); return route.fulfill({ status: 200, body, headers: { ...sec, "content-type": types[path.split(".").pop()] ?? "application/octet-stream" } }); }
  catch { return route.fulfill({ status: 404, body: "nf" }); }
});
await p.addInitScript(() => { window.__msgs = []; new MutationObserver(() => { const m = document.getElementById("loadmsg");
  if (m && !m.hidden) window.__msgs.push(m.textContent); }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true }); });
await p.goto("http://oc.test/app/");
await p.waitForSelector("table.ev", { timeout: 30000, state: "attached" });
// UX.md welcome: shown once, Esc closes, not shown on reload, "How it works" reopens it.
await p.waitForSelector("dialog#welcome[open]", { timeout: 5000 }).catch(() => null);
ok(await p.evaluate(() => !!document.querySelector("dialog#welcome")?.open), "first visit shows the welcome dialog");
ok((await p.textContent("#wl-n")) === "1 of 3", "welcome shows 1 of 3");
await p.keyboard.press("Escape");
await p.waitForFunction(() => localStorage.getItem("oc_seen_welcome") === "1", null, { timeout: 3000 }).catch(() => null);
ok(await p.evaluate(() => !document.querySelector("dialog#welcome")?.open && localStorage.getItem("oc_seen_welcome") === "1"), "Esc closes it and remembers");
const text = await p.textContent("main");
ok(pages > 1, `history spans ${pages} pages`);
ok(saw429, "a 429 was served and retried");
ok(await p.evaluate(() => window.__msgs.some((t) => /\d+ of \d+ pages/.test(t))), "first load shows a page-count progress line");
ok((await p.textContent("#who")) === "lifter_lb", "username shown");
ok(text.includes("180.8") && !/Best \(kg\)/.test(await p.innerHTML("main")), "weights shown in lb (snatch 82 kg = 180.8 lb)");
ok(text.includes("Technique is one likely reason"), "verdict rendered");
ok(!text.includes("Sample lifter"), "no sample label on real data");
const href = await p.getAttribute("td.ev-best a", "href");
ok(href?.startsWith("https://hevy.com/workout/"), "best links to the Hevy workout");
ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no horizontal scroll at 390");
ok(await p.evaluate(() => !document.querySelector("table.ev").checkVisibility()), "lifts table collapsed by default");
const firstReads = pageReads;
await p.click('a.tab[href*="view=zones"]');
await p.waitForSelector('svg.zstacks', { timeout: 30000 });
ok(await p.evaluate(() => !document.querySelector("dialog#welcome")?.open), "welcome not shown again on the next page");
await p.click("#howit");
ok(await p.evaluate(() => !!document.querySelector("dialog#welcome")?.open), "How it works reopens the welcome");
await p.click('#welcome [data-wl="skip"]');
ok(pageReads === firstReads && eventReads === 1, `tab switch reads only changes (${pageReads - firstReads} page reads, ${eventReads} events read)`);
await p.goto("http://oc.test/app/");
await p.waitForSelector('svg.zstacks', { timeout: 30000 });
ok(await p.evaluate(() => localStorage.getItem("oc_view") === "zones"), "last tab remembered: /app/ reopens Training load");
ok(await p.evaluate(() => !!sessionStorage.getItem("oc_ws")), "history copy kept in session storage");
ok((await p.textContent("main")).includes("Prilepin"), "zones tab renders on real data");
ok(await p.evaluate(() => [...document.querySelectorAll(".zstacks")].filter((g) => g.checkVisibility()).length === 1 && [...document.querySelectorAll(".zlift table")].every((g) => !g.checkVisibility())), "Training load opens with one picture; the tables wait behind a disclosure");
ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "zones: no horizontal scroll at 390");
ok((await p.getAttribute('a.tab.on', 'href'))?.includes("zones"), "current tab marked");
await p.click('a.tab[href*="view=sinclair"]');
await p.waitForSelector(".sform");
await p.check('input[value="women"]');
await p.fill("#bw", "176");
await p.press("#bw", "Tab");
await p.waitForFunction(() => document.querySelector("main")?.textContent.includes("Sinclair points"));
await p.waitForSelector(".chart svg");
const st = await p.textContent("main");
ok(st.includes("women's table") && st.includes("Sinclair points"), "sinclair: table choice + typed lb bodyweight give a score");
ok(await p.evaluate(() => document.activeElement && document.activeElement !== document.body), "typing a bodyweight + Tab keeps keyboard focus on the page (QA 33)");
ok(await p.evaluate(() => document.querySelector("details.settings")?.open === true && document.activeElement?.id === "usebw"), "sinclair: settings panel stays open after bw + Tab, focus on #usebw (QA 34)");
await p.fill("#bw", "178"); await p.press("#bw", "Tab");
await p.waitForFunction(() => document.querySelector("details.settings .u") && document.querySelector("details.settings summary")?.textContent.includes("178"));
ok(await p.evaluate(() => document.querySelector("details.settings")?.open === true), "sinclair: editing bodyweight keeps the panel open (QA 34)");
await p.check('input[value="men"]');
ok(await p.evaluate(() => document.querySelector("details.settings")?.open === true), "sinclair: switching table keeps the panel open (QA 34)");
await p.check('input[value="women"]');
ok(await p.evaluate(() => JSON.parse(localStorage.getItem("oc_pref")).bw > 80 && !document.cookie.includes("oc_")), "sinclair prefs kept in local storage, not in a cookie");
ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "sinclair: no horizontal scroll at 390");
ok(await p.evaluate(() => !!localStorage.getItem("oc_sinclair_high:lifter_lb:women")), "sinclair: first visit records the high (no sticker)");
await p.evaluate(() => localStorage.setItem("oc_sinclair_high:lifter_lb:women", JSON.stringify({ s: 1, t: 1 })));
await p.reload(); await p.waitForSelector(".chart svg");
ok(!!(await p.$(".sticker.st-sinclair")) && (await p.textContent("main")).includes("New Sinclair high"), "sinclair: a beaten high earns the sticker");
await p.reload(); await p.waitForSelector(".chart svg");
ok(!(await p.$(".sticker.st-sinclair")), "sinclair: the sticker is earned once");
await p.evaluate(() => { const d = document.querySelector("#usebw")?.closest("details"); if (d) d.open = true; });
await p.click("#usebw");
await p.waitForFunction(() => /from Hevy, /.test(document.querySelector("main")?.textContent ?? ""), null, { timeout: 5000 }).catch(() => {});
const st2 = await p.textContent("main");
ok(/175\.0 lb bodyweight \(from Hevy, \w+/.test(st2) || /bodyweight \(from Hevy, [^)]+\)/.test(st2), "sinclair: Hevy weigh in used and dated ('from Hevy, <date>')");
await p.click('a.tab[href*="view=session"]');
await p.waitForSelector("table.plan");
ok(posts === 0, "nothing posted to Hevy before save");
const lb = await p.textContent("table.plan");
ok(/45 \+|25 \+|35 \+/.test(lb), "plates per side shown in lb plates");
ok((await p.getAttribute("#main", "aria-live")) === null, "main is not one big live region (QA 30)");
await p.focus("[data-t]:nth-child(2)"); await p.keyboard.press("Enter");
ok(await p.evaluate(() => document.activeElement?.matches("[data-t].on")), "keyboard pick of a session keeps focus on it after the re-render (QA 31)");
await p.click("#save");
await p.waitForSelector('[role="alert"]');
ok((await p.textContent('[role="alert"]')).includes("4 routines"), "free plan routine cap explained (403 routine-limit-exceeded)");
await p.click("#save");
await p.waitForSelector('[role="status"]');
ok((await p.textContent("main")).includes("Saved"), "second save succeeds");
ok((await p.getAttribute("[role=status] a", "href")) === "https://hevy.com/routines", "save confirmation links to Hevy routines (hevy.com/routines = real page, login redirect)");
ok(await p.evaluate(() => document.activeElement?.id === "savemsg"), "focus moves to the save confirmation");
ok(await p.isDisabled("#save") && (await p.textContent("#save")).includes("Saved to Hevy") && posts === 2, "after a good save the button is spent (no duplicate routine)");
ok(posted?.csrf === "1" && posted.body.routine.exercises.length > 0 && posted.body.routine.exercises.every((e) => e.sets.every((s) => s.weight_kg > 0)), "routine payload has CSRF header and kg loads");
await p.click('a.tab[href*="view=weak"]');
await p.waitForSelector("table.ev", { state: "attached" });
ok(!(await p.isVisible('select[data-map="CUSTOM1"]')) && (await p.textContent(".mapbox summary")).includes("1 not counted"), "mapping offer starts folded, with a count");
await p.click(".mapbox summary");
ok(await p.isVisible('select[data-map="CUSTOM1"]'), "unknown custom exercise offered for mapping");
ok(!(await p.textContent("table.ev")).includes("223.3"), "unmapped custom exercise not counted");
await p.selectOption('select[data-map="CUSTOM1"]', "snatch");
await p.waitForFunction(() => document.querySelector("table.ev")?.textContent.includes("223.3"));
ok(await p.evaluate(() => localStorage.getItem("oc_map").includes('"CUSTOM1":"snatch"') && !document.cookie.includes("oc_")), "mapping kept in local storage, not in a cookie");
await p.reload();
await p.waitForSelector("table.ev", { timeout: 30000, state: "attached" });
ok((await p.textContent("table.ev")).includes("223.3") && (await p.inputValue('select[data-map="CUSTOM1"]')) === "snatch", "mapping survives reload; mapped set counts as a snatch");
ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "mapping table: no horizontal scroll at 390");
// Tab dot: the mapped snatch changes Training load and Sinclair, both opened earlier -> exactly one dot, on the first.
const dots = await p.$$eval("a.tab .tdot", (els) => els.map((e) => e.parentElement.getAttribute("href")));
ok(dots.length === 1 && dots[0].includes("view=zones"), `one dot on the changed Training load tab (${JSON.stringify(dots)})`);
// "Since your last visit": the mapped 101.3 kg set is a new snatch best -> one line; Dismiss stores it; gone after reload.
const since = (await p.textContent("#since").catch(() => "")) || "";
ok(/snatch best 223\.3 lb/.test(since), `since-last-visit line on a real change (${since.slice(0, 80)})`);
await p.click("#since-x");
await p.reload();
await p.waitForSelector("table.ev", { timeout: 30000, state: "attached" });
ok(!(await p.$("#since")), "since-last-visit line gone after Dismiss + reload");
await p.screenshot({ path: "/tmp/claude-0/map390.png", fullPage: true });
await p.click('a.tab[href*="view=zones"]');
await p.waitForSelector('svg.zstacks');
const dots2 = await p.$$eval("a.tab .tdot", (els) => els.map((e) => e.parentElement.getAttribute("href")));
ok(!dots2.some((h) => h.includes("view=zones")) && dots2.length <= 1, `opening the tab clears its dot (${JSON.stringify(dots2)})`);
await p.click("#disc");
await p.waitForURL(/connect=disconnected/);
ok(await p.isVisible("#notice"), "disconnect notice shown on start page");
ok(await p.evaluate(() => sessionStorage.getItem("oc_ws") === null), "disconnect deletes the history copy");
ok(await p.evaluate(() => !Object.keys(localStorage).some((k) => k.startsWith("oc_last_seen:") || k.startsWith("oc_tabs:"))), "disconnect deletes the last-visit summary and tab fingerprints");
await b.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
