import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSession, groupSets, TEMPLATES, routinePayload, templateIdsFromHistory, saveErrorMessage } from "../src/core/session.ts";
import { sampleWorkouts } from "../src/demo/sampleLifter.ts";

test("snatch heavy day in kg rounds to plates", () => {
  const p = buildSession(TEMPLATES[0], { snatch: 84, backSquat: 144 });
  assert.deepEqual(p.missing, []);
  const sn = p.items.find((i) => i.lift === "snatch")!;
  assert.deepEqual(sn.sets.map((s) => s.load), [59, 67, 71, 76, 78, 67, 67]); // 58.8, 67.2, 71.4, 75.6, 78.1 (93% heavy single), 67.2 x2
  assert.ok(p.missing.includes("snatch") === false);
  assert.ok(p.items.some((i) => i.lift === "snatchPull" && i.sets[0].load === 88));
});

test("lb users get 5 lb steps and kg payload", () => {
  const p = buildSession(TEMPLATES[1], { cleanJerk: 108, frontSquat: 117, clean: 111 }, "lb");
  for (const it of p.items) for (const s of it.sets) { assert.equal(s.load % 5, 0); assert.equal(s.unit, "lb"); }
  const jk = p.items.find((i) => i.lift === "jerk")!; // jerks from the rack, 85% of C&J
  assert.equal(jk.baseLift, "cleanJerk"); assert.equal(jk.sets.length, 3);
  const first = p.items[0].sets[0]; // 75.6 kg = 166.7 lb -> 165
  assert.equal(first.load, 165);
  assert.equal(first.kg, 74.84);
});

test("routine payload uses the user's own template ids; missing lifts reported", () => {
  const ws = sampleWorkouts(new Date("2026-12-20T20:00:00Z"));
  const ids = templateIdsFromHistory(ws);
  assert.equal(ids.snatch, "demo-snatch");
  const plan = buildSession(TEMPLATES[0], { snatch: 84 });
  assert.deepEqual(plan.missing, ["backSquat"]);
  const { body, skipped } = routinePayload(plan, ids);
  assert.equal(body.routine.exercises.length, 2);
  assert.equal(body.routine.exercises[0].exercise_template_id, "demo-snatch");
  assert.equal(skipped.length, 0);
  assert.match(saveErrorMessage(403, { error: "routine-limit-exceeded" }), /up to 4 routines/);
  // A 5xx can come after Hevy stored the routine: never claim that nothing changed (Review 23).
  for (const c of [500, 502, 504]) { assert.match(saveErrorMessage(c, null), /could not confirm/); assert.doesNotMatch(saveErrorMessage(c, null), /Nothing was changed/); }
  for (const c of [400, 401, 403, 429]) assert.match(saveErrorMessage(c, null), /Nothing was changed/);
});

test("groupSets collapses consecutive identical sets only", () => {
  const p = buildSession(TEMPLATES[0], { snatch: 84, backSquat: 144 });
  const g = groupSets(p.items[0].sets);
  // 70x2, 80x1, 85x1, 90x1, 93x1, 80x2 (2 sets)
  assert.deepEqual(g.map((x) => [x.first, x.count, x.set.pct]), [[1, 1, 0.7], [2, 1, 0.8], [3, 1, 0.85], [4, 1, 0.9], [5, 1, 0.93], [6, 2, 0.8]]);
  const sq = groupSets(p.items.find((i) => i.lift === "backSquat")!.sets);
  assert.equal(sq.length, 1); assert.equal(sq[0].count, 4);
});
