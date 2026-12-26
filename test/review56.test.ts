// Regressions from the independent review of 2026-12-26 (comps/hevy-labs/REVIEW-OPUS56.md).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { weakLinkModel, noOly, cleanFromSquat } from "../src/core/weaklink.ts";
import { collectSets, currentBests, maxBests } from "../src/core/bests.ts";
import { sinclairModel } from "../src/core/sinclairModel.ts";
import { templateIdsFromCatalog, baseNote } from "../src/core/session.ts";
import { pack, unpack, disconnect, fetchBodyweights, fetchTemplates, saveRoutine } from "../src/client/hevy.ts";
import type { HevyWorkout } from "../src/core/types.ts";

const NOW = new Date("2026-12-20T20:00:00Z");
const log = (...sets: Array<[string, number, number]>): HevyWorkout[] => [{ id: "w", title: "t", start_time: "2026-12-10T10:00:00Z",
  exercises: sets.map(([title, weight_kg, reps], index) => ({ index, title, exercise_template_id: title, sets: [{ index: 0, type: "normal", weight_kg, reps }] })) }];

test("H1: squats without Olympic lifts give no verdict, not 'nothing stands out'", () => {
  const m = weakLinkModel(log(["Front Squat (Barbell)", 60, 1], ["Squat (Barbell)", 100, 1]), NOW);
  assert.equal(m.thin, true);
  assert.match(m.verdict, /^Not enough data yet/);
});
test("QA20.1: a heavier set of 2+ outranks a lighter single: listed with its reps, unjudged, no false verdict", () => {
  const ws = log(["Snatch", 60, 1], ["Snatch", 75, 2], ["Clean and Jerk", 95, 1]);
  const b = currentBests(collectSets(ws), NOW).get("snatch")!.recent!;
  assert.deepEqual([b.weightKg, b.reps], [75, 2]);
  const m = weakLinkModel(ws, NOW);
  assert.equal(m.ratios[0].value, null); assert.equal(m.limiter, null); assert.equal(m.thin, true);
  assert.match(m.verdict, /heaviest snatch .*set of 2 or more\. Log a heavier single/);
});
test("QA20.1: a single as heavy as the heaviest set is the best, and is judged", () => {
  const m = weakLinkModel(log(["Snatch", 75, 2], ["Snatch", 75, 1], ["Clean and Jerk", 95, 1]), NOW);
  assert.equal(m.bests.find((b) => b.lift === "snatch")!.recent!.reps, 1);
  assert.equal(m.ratios[0].value!.toFixed(4), (75 / 95).toFixed(4));
});
test("QA20.2: next session says when a load base is a set of several reps", () => {
  assert.match(baseNote(5), /set of 5.*light/); assert.equal(baseNote(1), "");
});
test("M1: the tab copy is compact and reads back exactly", () => {
  const ws = log(["Snatch", 60.5, 1], ["Bench Press (Barbell)", 80, 5]);
  assert.deepEqual(unpack(pack(ws)), ws);
  assert.ok(JSON.stringify(pack(ws)).length < JSON.stringify(ws).length * 0.7);
});
test("no Olympic lifts: noOly finds them anywhere in the log; the squat line uses Everett's range and needs a set of 1 to 5", () => {
  assert.equal(noOly(log(["Bench Press (Barbell)", 80, 5])), true); assert.equal(noOly(log(["Hang Power Clean", 60, 3])), false);
  const c = cleanFromSquat(log(["Squat (Barbell)", 100, 1]), NOW)!;
  assert.deepEqual([c.squatKg, Math.round(c.loKg), Math.round(c.hiKg), c.estimated], [100, 74, 80, false]);
  assert.equal(cleanFromSquat(log(["Squat (Barbell)", 100, 8]), NOW), null);
});
test("H5: with no single the heaviest set is still listed with its reps, but is never judged against a single", () => {
  const ws = log(["Snatch", 60, 5], ["Clean and Jerk", 60, 1]);
  assert.equal(maxBests(collectSets(ws), NOW).get("snatch")!.recent!.reps, 5);
  const m = weakLinkModel(ws, NOW);
  assert.equal(m.thin, true); assert.equal(m.limiter, null);
  assert.match(m.verdict, /Log a heavier single/);
  assert.equal(m.bests.find((b) => b.lift === "snatch")!.recent!.reps, 5);
});
test("H10: a 401 on save refreshes the session once and retries once", async () => {
  const seen: string[] = []; let fresh = false;
  const f = async (u: string, i?: RequestInit) => {
    seen.push(`${i?.method ?? "GET"} ${u}`);
    if (u === "/auth/session") { fresh = true; return Response.json({ connected: true }); }
    return fresh ? Response.json({ routine: {} }) : Response.json({ error: "expired" }, { status: 401 });
  };
  assert.equal((await saveRoutine(f, { routine: {} })).status, 200);
  assert.deepEqual(seen, ["POST /api/v1/routines", "GET /auth/session", "POST /api/v1/routines"]);
});
test("H10: still signed out after the refresh: no second save, the 401 is reported; other errors are never retried", async () => {
  let n = 0;
  const out = async (u: string) => u === "/auth/session" ? Response.json({ connected: false }) : (n++, Response.json({ error: "expired" }, { status: 401 }));
  assert.equal((await saveRoutine(out, {})).status, 401); assert.equal(n, 1);
  n = 0; assert.equal((await saveRoutine(async () => (n++, new Response("", { status: 500 })), {})).status, 500); assert.equal(n, 1);
});
test("H10: bodyweights recover from an expired token too", async () => {
  let fresh = false;
  const f = async (u: string) => u === "/auth/session" ? (fresh = true, Response.json({ connected: true }))
    : fresh ? Response.json({ page: 1, page_count: 1, body_measurements: [{ date: "2026-12-01", weight_kg: 80 }] }) : Response.json({ error: "expired" }, { status: 401 });
  assert.deepEqual(await fetchBodyweights(f), [{ date: "2026-12-01", kg: 80 }]);
});
test("H4: exercise templates fill in lifts the user never logged; custom exercises are not used", async () => {
  const pages = [[{ id: "c1", title: "Snatch", is_custom: true }, { id: "s2", title: "Snatch (Barbell)", is_custom: false }, { id: "s1", title: "Snatch", is_custom: false }],
    [{ id: "p", title: "Snatch Pull (Barbell)", is_custom: false }, { id: "d", title: "Front Squat (Dumbbell)", is_custom: false }]];
  const f = async (u: string) => { const p = Number(new URL("https://x" + u).searchParams.get("page")); return Response.json({ page: p, page_count: 2, exercise_templates: pages[p - 1] }); };
  assert.deepEqual(templateIdsFromCatalog(await fetchTemplates(f)), { snatch: "s1", snatchPull: "p" });
});
test("H9: disconnect reports whether it worked", async () => {
  assert.equal(await disconnect(async () => new Response("", { status: 503 })), false);
  assert.equal(await disconnect(async () => { throw new Error("offline"); }), false);
  assert.equal(await disconnect(async () => Response.json({ connected: false })), true);
});
test("H8: the Sinclair screen does not claim that nothing is saved", () => {
  assert.doesNotMatch(readFileSync(new URL("../src/ui/sinclair.ts", import.meta.url), "utf8"), /Nothing is saved/);
  assert.ok(sinclairModel);
});

import { verdictFor } from "../src/core/weaklink.ts";
import { handle } from "../src/worker.ts";
test("H2: the verdict names more than one of the reasons the cited coach lists", () => {
  for (const k of ["snatch", "cleanJerk"] as const) assert.match(verdictFor([], k), /one likely reason.*others coach Greg Everett lists/);
  assert.match(verdictFor([], "cleanJerk"), /squat strength/);
});
test("M5: another site cannot disconnect the user; Hevy unreachable is a clean 502", async () => {
  const env = { HEVY_CLIENT_ID: "i", HEVY_CLIENT_SECRET: "s", COOKIE_KEY: Buffer.alloc(32, 1).toString("base64"), HEVY_API_BASE: "http://127.0.0.1:1" };
  const post = (h: Record<string, string>) => handle(new Request("https://x/auth/disconnect", { method: "POST", headers: h }), env);
  assert.equal((await post({})).status, 403); assert.equal((await post({})).headers.get("set-cookie"), null);
  assert.equal((await post({ "x-oc": "1" })).status, 200);
  const { seal } = await import("../src/worker.ts");
  const cookie = "oc_s=" + await seal(env, { a: "a", r: "r", e: Date.now() / 1000 + 999, u: "u" });
  assert.equal((await handle(new Request("https://x/api/v1/workouts", { headers: { cookie } }), env)).status, 502);
});
