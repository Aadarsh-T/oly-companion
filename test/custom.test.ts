import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMap, setMapping, mappableExercises, applyMap, MAX_MAPPED } from "../src/core/custom.ts";
import { LIFT_LABEL, liftOf, type LiftKey } from "../src/core/lifts.ts";
import { collectSets } from "../src/core/bests.ts";
import type { HevyWorkout } from "../src/core/types.ts";

const W = (id: string, exs: Array<[string, string, number, number, string?]>): HevyWorkout => ({ id, title: "Session " + id,
  start_time: "2026-12-01T10:00:00Z", exercises: exs.map(([title, tid, kg, reps, type], i) => ({ index: i, title, exercise_template_id: tid,
    sets: [{ index: 0, type: type ?? "normal", weight_kg: kg, reps }] })) });

test("every lift label maps back to its own lift (applyMap relies on this)", () => {
  for (const k of Object.keys(LIFT_LABEL) as LiftKey[]) assert.equal(liftOf(LIFT_LABEL[k]), k, LIFT_LABEL[k]);
});

test("parseMap drops junk and unknown lifts and caps the size", () => {
  assert.deepEqual(parseMap(null), {});
  assert.deepEqual(parseMap("{not json"), {});
  assert.deepEqual(parseMap("[1,2]"), {});
  assert.deepEqual(parseMap(JSON.stringify({ a1: "snatch", b2: "deadlift", "bad id!": "clean", c3: 5 })), { a1: "snatch" });
  const big: Record<string, string> = {};
  for (let i = 0; i < 40; i++) big["id" + i] = "clean";
  assert.equal(Object.keys(parseMap(JSON.stringify(big))).length, MAX_MAPPED);
});

test("setMapping adds and removes", () => {
  const m = setMapping({}, "x1", "cleanJerk");
  assert.deepEqual(m, { x1: "cleanJerk" });
  assert.deepEqual(setMapping(m, "x1", ""), {});
});

test("mappableExercises lists unknown loaded exercises, mapped ones first, skips known lifts and warmup-only", () => {
  const ws = [W("1", [["Snatch", "T1", 80, 1], ["Comp Lift A", "C1", 70, 1], ["Comp Lift A", "C1", 72, 1], ["Box Jump", "C2", 0, 5],
    ["Tall Snatch", "C3", 40, 3], ["Warm thing", "C4", 30, 5, "warmup"]])];
  const u = mappableExercises(ws, { C3: "hangSnatch" });
  assert.deepEqual(u.map((x) => [x.id, x.sets, x.mapped]), [["C3", 1, "hangSnatch"], ["C1", 2, null]]);
});

test("applyMap makes a custom exercise count as the mapped lift, and leaves recognised titles alone", () => {
  const ws = [W("1", [["My comp snatch", "C1", 85, 1], ["Back Squat", "T2", 140, 3]])];
  assert.equal(collectSets(ws).has("snatch"), false);
  const mapped = applyMap(ws, { C1: "snatch", T2: "frontSquat" });
  const sets = collectSets(mapped);
  assert.equal(sets.get("snatch")!.made[0].weightKg, 85);
  assert.equal(sets.has("backSquat"), true); // a recognised title is never renamed
  assert.equal(ws[0].exercises[0].title, "My comp snatch"); // input not mutated
});
