// Browser smoke of typed bests (QHEVY-TYPED), Hevy mocked: signed in, no snatch or clean & jerk in the log -> type bests -> the POST /v1/routines body.
// Real local server, so the cookies and bodies seen are the ones the browser really sends. Usage: npm run build && node test/e2e/typed.smoke.mjs
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const root = new URL("../../public/", import.meta.url);
const sec = Object.fromEntries([...readFileSync(new URL("_headers", root), "utf8").matchAll(/^ {2}([\w-]+): (.+)$/gm)].map((m) => [m[1], m[2]])); // same headers as live
delete sec["Strict-Transport-Security"];
const types = { html: "text/html", css: "text/css", js: "text/javascript", svg: "image/svg+xml", png: "image/png", woff2: "font/woff2" };
const CATALOG = [["SN", "Snatch"], ["SP", "Snatch Pull"], ["CJ", "Clean and Jerk"], ["JK", "Split Jerk"], ["CP", "Clean Pull"], ["FS", "Front Squat"], ["SQ", "Squat (Barbell)"], ["DB", "Snatch (Dumbbell)"]].map(([id, title]) => ({ id, title, is_custom: false }));
const wk = (title, id, sets) => ({ id: "w-" + id, title: "Monday", start_time: new Date(Date.now() - 864e5).toISOString(), exercises: [{ index: 0, title, exercise_template_id: id, sets }] });
const BENCH = [wk("Bench Press (Barbell)", "BP", [{ index: 0, type: "normal", weight_kg: 80, reps: 5 }])];
const SQUAT = [wk("Squat (Barbell)", "SQ", [{ index: 0, type: "normal", weight_kg: 150, reps: 1 }])];
const POWER = [wk("Power Clean", "PC", [{ index: 0, type: "normal", weight_kg: 90, reps: 1 }])];
const SNATCH = [wk("Snatch", "SN", [{ index: 0, type: "normal", weight_kg: 70, reps: 1 }])];
let ws, unit, catalog, limit, wait, posts, seen, catReads, fails = 0;
const reset = (o = {}) => { ({ ws = BENCH, unit = "kg", catalog = CATALOG, limit = false, wait = 0 } = o); posts = []; seen = []; catReads = 0; };
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const srv = createServer(async (q, r) => {
  const u = new URL(q.url, "http://localhost"); let body = ""; for await (const c of q) body += c;
  seen.push({ path: u.pathname, all: q.url + JSON.stringify(q.headers) + (u.pathname === "/api/v1/routines" ? "" : body) });
  const j = (o, s = 200) => { r.writeHead(s, { "content-type": "application/json" }); r.end(JSON.stringify(o)); };
  if (u.pathname === "/auth/session") return j({ connected: true, username: "typist" });
  if (u.pathname === "/auth/disconnect") return j({ connected: false });
  if (u.pathname === "/api/v1/user/info") return j({ data: { weight_unit: unit } });
  if (u.pathname === "/api/v1/exercise_templates") { catReads++; return catalog ? j({ page: 1, page_count: 1, exercise_templates: catalog }) : j({ error: "no" }, 400); }
  if (u.pathname === "/api/v1/workouts/events") return j({ page: 1, page_count: 1, events: [] });
  if (u.pathname === "/api/v1/workouts") return j({ page: 1, page_count: 1, workouts: ws });
  if (u.pathname === "/api/v1/routines") { posts.push({ method: q.method, csrf: q.headers["x-oc"], body: JSON.parse(body) }); await new Promise((d) => setTimeout(d, wait)); return limit ? j({ error: "routine-limit-exceeded" }, 403) : j({ routine: [{ id: "r1" }] }, 201); }
  const path = u.pathname.endsWith("/") ? u.pathname + "index.html" : u.pathname;
  try { const f = readFileSync(new URL("." + path, root)); r.writeHead(200, { ...sec, "content-type": types[path.split(".").pop()] ?? "application/octet-stream" }); r.end(f); }
  catch { r.writeHead(404); r.end("nf"); }
});
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const O = `http://127.0.0.1:${srv.address().port}`, b = await chromium.launch();
const errs = [];
async function fresh(o, width = 390) {
  reset(o);
  const cx = await b.newContext({ viewport: { width, height: 900 } });
  await cx.addInitScript(() => localStorage.setItem("oc_seen_welcome", "1"));
  const p = await cx.newPage(); p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => { if (m.type() === "error" && !/status of 40[03]/.test(m.text())) errs.push(m.text()); });
  await p.goto(O + "/app/?view=session"); await p.waitForSelector("h1");
  await p.waitForFunction(() => /Next session/i.test(document.querySelector("main h1")?.textContent ?? ""));
  return p;
}
const main = async (p) => (await p.textContent("main")).replace(/\s+/g, " ");
const type = async (p, o) => { for (const [k, v] of Object.entries(o)) await p.fill("#tb-" + k, v); await p.click('#typedform button[type="submit"]'); };
// Optional: AXE=path/to/axe.min.js also audits the form empty, with errors, built and saved.
const axe = async (p, n) => { if (!process.env.AXE) return; await p.evaluate(readFileSync(process.env.AXE, "utf8"));
  const v = await p.evaluate(async () => (await window.axe.run(document, { resultTypes: ["violations"] })).violations.map((x) => x.id + " " + x.nodes[0].target)); ok(!v.length, `axe ${n}: clean ${v.join("; ")}`); };
const flat = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const shot = async (p, n) => { await axe(p, n); if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/typed-${n}.png`, fullPage: true }); };

// 1. Bench only: form open and empty, sample labelled, nothing to save, Hevy's list not read yet.
let p = await fresh();
ok((await p.$$eval("[data-typed]", (e) => e.map((x) => x.value + (x.placeholder ?? "")))).join("") === "", "form starts empty: no sample numbers, no placeholders");
ok(/synthetic data, not yours/.test(await main(p)) && !(await p.$("#save")) && catReads === 0, "before typing: labelled sample, no save button, Hevy's exercise list not read");
ok(await flat(p), "no horizontal scroll at 390"); await shot(p, "empty-390");
await p.click('#typedform button[type="submit"]');
ok(/Type at least one best/.test(await p.textContent('#typederr[role="alert"]')) && !(await p.$("#save")), "empty form: asks for one best, builds nothing");
await type(p, { snatch: "800", cleanJerk: "abc", backSquat: "140" });
ok((await p.$$('[aria-invalid="true"]')).length === 2 && (await p.inputValue("#tb-snatch")) === "800" && (await p.inputValue("#tb-backSquat")) === "140", "out of range and non-numbers flagged at their fields; what was typed stays");
ok(await p.evaluate(() => document.activeElement?.id === "tb-snatch" && !localStorage.getItem("oc_typed")), "focus goes to the first wrong field; nothing stored"); await shot(p, "errors-390");
await p.fill("#tb-snatch", "80,5"); await p.fill("#tb-cleanJerk", "100"); await p.press("#tb-cleanJerk", "Enter");
await p.waitForSelector("#save:not([disabled])");
let t = await main(p);
ok(!/synthetic|Sample lifter/.test(t), "after typing: no sample label left on the screen");
ok(/Bests you typed: snatch 80\.5, clean & jerk 100, back squat 140 kg/.test(t) && /snatch best you typed, 80\.5 kg/.test(t), "loads labelled as typed");
ok(!/from your (own )?(Hevy )?log|in your Hevy log/i.test(t), "never says the numbers come from the log");
ok(await flat(p), "typed: no horizontal scroll at 390"); await shot(p, "built-390");
ok(posts.length === 0, "nothing posted before the button");
await p.click("#save"); await p.waitForSelector("#savemsg");
let ro = posts[0]?.body.routine;
ok(posts.length === 1 && posts[0].method === "POST" && posts[0].csrf === "1", "one POST with the CSRF header");
ok(JSON.stringify(ro.exercises.map((e) => e.exercise_template_id)) === '["SN","SP","SQ"]', `every lift of the plan is in the routine, plain barbell ids (${ro.exercises.map((e) => e.exercise_template_id)})`);
ok(JSON.stringify(ro.exercises[0].sets.map((s) => [s.weight_kg, s.reps])) === "[[56,2],[64,1],[68,1],[72,1],[75,1],[64,2],[64,2]]", `snatch loads from 80.5 (${JSON.stringify(ro.exercises[0].sets.map((s) => s.weight_kg))})`);
ok(ro.exercises[2].sets.every((s) => s.weight_kg === 112 && s.reps === 3), "squat loads from the typed 140");
ok(ro.notes === "Loads from bests typed in Oly Companion, rounded to plates." && Object.keys(ro).sort().join() === "exercises,folder_id,notes,title", `routine note says typed (${ro.notes})`);
ok(await p.isDisabled("#save") && !/Left out:/.test(await p.textContent("#savemsg")), "saved once; nothing left out"); await p.waitForTimeout(1500);
ok(await flat(p), "saved: no horizontal scroll at 390 once the stamp has landed"); await shot(p, "saved-390");
// 2. The other two sessions.
await p.click('[data-t="cj-volume"]'); t = await main(p);
ok(/Left out, no best typed or logged: front squat/.test(t), "C&J volume: names the front squat it cannot plan");
await p.click("#save"); await p.waitForSelector("#savemsg");
ok(JSON.stringify(posts[1].body.routine.exercises.map((e) => e.exercise_template_id)) === '["CJ","JK","CP"]', "C&J volume: every planned lift is posted");
await p.click('[data-t="wave-3"]'); await p.click("#save"); await p.waitForSelector("#savemsg");
ok(JSON.stringify(posts[2].body.routine.exercises.map((e) => e.exercise_template_id)) === '["SN","CJ"]', "wave: both lifts posted");
// 3. Used on this screen only, and never sent.
await p.goto(O + "/app/?view=weak"); await p.waitForSelector("#h-weak");
t = await main(p);
ok(/synthetic data, not yours/.test(t) && !/80\.5/.test(t) && /type your bests on Next session/.test(t), "Weak link: still the sample, no typed number, points to Next session");
for (const v of ["zones", "sinclair"]) { await p.goto(`${O}/app/?view=${v}`); await p.waitForSelector(".guest"); ok(!/80\.5/.test(await main(p)), `${v}: no typed number`); }
ok(await p.evaluate(() => Object.keys(localStorage).every((k) => k === "oc_typed" || !/80\.5/.test(localStorage.getItem(k))) && !Object.keys(localStorage).some((k) => /oc_(last_seen|stickers|tabs|sinclair_high)/.test(k)) && !document.cookie), "no sticker, summary, tab or Sinclair record, no cookie");
ok(!seen.some((s) => /80\.5|80%2C5|oc_typed/.test(s.all)), `typed bests in none of ${seen.length} requests (only the saved loads go out)`);
// 4. Kept over a reload; editing; clearing; Disconnect.
await p.goto(O + "/app/?view=session"); await p.waitForSelector("#save");
ok(/Bests you typed: snatch 80\.5/.test(await main(p)) && !(await p.evaluate(() => document.querySelector("#typed").open)) && catReads === 1, "typed bests kept after a reload, form folded, list read once per tab");
await p.click("#typed > summary"); await type(p, { snatch: "90", backSquat: "" });
await p.waitForFunction(() => /snatch 90, clean & jerk 100 kg/.test(document.querySelector("#typed summary").textContent));
await p.click('[data-t="sn-heavy"]');
ok(/no best typed or logged: back squat/.test(await main(p)), "emptying one field drops that lift and says so");
await p.click("#typed > summary"); await p.click("#typedclear");
ok(/synthetic data, not yours/.test(await main(p)) && !(await p.$("#save")) && (await p.inputValue("#tb-snatch")) === "" && await p.evaluate(() => !/\d/.test(localStorage.getItem("oc_typed") ?? "")), "Clear typed bests: back to the labelled sample, nothing kept");
await type(p, { snatch: "80" }); await p.waitForSelector("#save");
await p.click("#disc"); await p.waitForURL(/connect=disconnected/);
ok(await p.evaluate(() => localStorage.getItem("oc_typed") === null), "Disconnect deletes the typed bests");
await p.context().close();

// 5. Pounds; the log's own squat fills in when none is typed.
p = await fresh({ ws: SQUAT, unit: "lbs" });
await type(p, { snatch: "185" }); await p.waitForSelector("#save:not([disabled])"); t = await main(p);
ok(/snatch 185 lb/.test(t) && /snatch best you typed, 185 lb/.test(t) && /back squat best in your Hevy log 330\.7 lb/.test(t), "lb: typed snatch and logged squat each carry their own label");
await p.click("#save"); await p.waitForSelector("#savemsg"); ro = posts[0].body.routine;
ok(ro.exercises.length === 3 && ro.exercises[0].sets[0].weight_kg === 58.97 && /and bests in this Hevy log/.test(ro.notes), `lb: 130 lb first set posted as 58.97 kg; note names both sources (${ro.exercises[0].sets[0].weight_kg})`);
await p.context().close();

// 6. Hevy's list lacks a lift; the list cannot be read; the 4 routine limit.
p = await fresh({ catalog: CATALOG.filter((c) => c.id !== "SP") });
await type(p, { snatch: "80", backSquat: "140" }); await p.waitForSelector("#save:not([disabled])");
ok(/no match for this lift/.test(await main(p)), "missing id: said at the lift before saving");
await p.click("#save"); await p.waitForSelector("#savemsg");
ok(/Left out: snatch pull\./.test(await p.textContent("#savemsg")) && posts[0].body.routine.exercises.length === 2, "missing id: the save message names the lift");
await p.context().close();
p = await fresh({ catalog: null });
await type(p, { snatch: "80" }); await p.waitForFunction(() => /could not be read/.test(document.querySelector("main").textContent), null, { timeout: 15000 }).catch(() => null);
ok(/exercise list could not be read/.test(await main(p)) && await p.isDisabled("#save"), "list unreadable: says so, save stays off");
await p.context().close();
for (const [name, cat] of [["unreadable", null], ["empty", []]]) {
  p = await fresh({ ws: SQUAT, catalog: cat });
  await type(p, { snatch: "80" }); await p.waitForFunction(() => /could not be read/.test(document.querySelector("main").textContent), null, { timeout: 15000 }).catch(() => null);
  ok(/this session cannot be saved yet/.test(await main(p)) && await p.isDisabled("#save"), `list ${name}, squat logged: no part of the session can be saved`);
  await p.context().close();
}
// A slow answer: nothing that changes the plan works until Hevy has answered, so "Saved" stands under the loads that were saved.
for (const lim of [false, true]) {
  p = await fresh({ wait: 1500, limit: lim });
  await type(p, { snatch: "80", cleanJerk: "100" }); await p.waitForSelector("#save:not([disabled])"); await p.click("#typed > summary"); await p.click("#barset > summary");
  const before = await p.$$eval(".load", (e) => e.map((x) => x.textContent).join());
  await p.click("#save"); await p.waitForFunction(() => /Saving/.test(document.querySelector("#save").textContent));
  const ctl = "[data-t], [data-bar], [data-collars], #typedform input, #typedform button";
  ok(await p.$$eval(ctl, (e) => e.length >= 12 && e.every((x) => x.disabled)), "while saving: form, session, bar and collar controls are off");
  await p.evaluate(() => { document.querySelector('[data-t="cj-volume"]').click(); document.querySelector('[data-bar="15"]')?.click(); document.querySelector("#typedclear").click(); });
  await p.waitForSelector("#savemsg");
  ok(posts.length === 1 && before === await p.$$eval(".load", (e) => e.map((x) => x.textContent).join()), "slow answer: one POST, and the loads on screen are the ones posted");
  ok(await p.$$eval(ctl, (e) => e.every((x) => !x.disabled)) && (await p.isDisabled("#save")) === !lim, `after the ${lim ? "refusal" : "save"}: controls back on, save button ${lim ? "on" : "off"}`);
  await p.context().close();
}
p = await fresh({ limit: true });
await type(p, { snatch: "80" }); await p.waitForSelector("#save:not([disabled])"); await p.click("#save"); await p.waitForSelector('#savemsg[role="alert"]');
ok(/up to 4 routines/.test(await p.textContent("#savemsg")) && posts.length === 1, "the 4 routine limit message stays");
await p.context().close();

// 7. Who gets the form.
p = await fresh({ ws: POWER }); ok(!!(await p.$("#typedform")) && !(await p.$(".guest")), "power cleans only: own log, form offered"); await p.context().close();
p = await fresh({ ws: [] }); ok(!!(await p.$("#typedform")), "empty log: form offered"); await p.context().close();
p = await fresh({ ws: SNATCH }); await p.evaluate(() => localStorage.setItem("oc_typed", '{"snatch":99}')); await p.reload(); await p.waitForSelector("table.plan");
ok(!(await p.$("#typedform")) && !/99|typed/.test(await main(p)), "a logged snatch: no form, and old typed bests are ignored"); await p.context().close();
p = await fresh(); await p.goto(O + "/app/?demo=1&view=session"); await p.waitForSelector("table.plan"); ok(!(await p.$("#typedform")), "sample lifter link: no form"); await p.context().close();
p = await fresh({}, 1280); ok(await flat(p), "no horizontal scroll at 1280"); await shot(p, "empty-1280"); await type(p, { snatch: "80", cleanJerk: "100", backSquat: "140" }); await p.waitForSelector("#save:not([disabled])"); await shot(p, "built-1280"); await p.context().close();
ok(errs.length === 0, `no page or console errors ${errs.slice(0, 3).join("; ")}`);
await b.close(); srv.close(); srv.closeAllConnections?.(); console.log(fails ? `${fails} FAILED` : "ALL PASS"); process.exit(fails ? 1 : 0);
