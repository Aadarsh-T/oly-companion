import { test } from "node:test";
import assert from "node:assert/strict";
import { canTypeBests, parseTyped, readTypedBests, withoutClean } from "../src/core/typed.ts";
import { TEMPLATES, buildSession, routinePayload, templateIdsFromCatalog } from "../src/core/session.ts";
import type { HevyWorkout } from "../src/core/types.ts";

const log = (title: string, set: { type?: string; weight_kg: number; reps: number }): HevyWorkout[] => [{ id: "w", title: "D", start_time: "2020-01-05T10:00:00Z",
  exercises: [{ index: 0, title, exercise_template_id: "T", sets: [{ index: 0, type: "normal", ...set }] }] }] as HevyWorkout[];

test("typing is offered only without any made snatch or clean & jerk, however old", () => {
  assert.equal(canTypeBests([]), true);
  assert.equal(canTypeBests(log("Squat (Barbell)", { weight_kg: 100, reps: 1 })), true);
  assert.equal(canTypeBests(log("Power Clean", { weight_kg: 70, reps: 1 })), true);
  assert.equal(canTypeBests(log("Snatch", { weight_kg: 60, reps: 0 })), true); // only a miss
  assert.equal(canTypeBests(log("Snatch", { weight_kg: 60, reps: 1 })), false);
  assert.equal(canTypeBests(log("Clean and Jerk", { weight_kg: 80, reps: 1 })), false);
});

test("typed fields: kg and lb, comma decimals, empty, out of range, not a number", () => {
  assert.deepEqual(parseTyped(" 82,5 ", "snatch", "kg"), { kg: 82.5 });
  assert.deepEqual(parseTyped("", "snatch", "kg"), { kg: null });
  assert.equal(parseTyped("185", "snatch", "lb").kg, 83.9146);
  for (const bad of ["19", "231", "abc", "80kg", "-80", "1e2", "0", "NaN", "8 0"]) assert.match(parseTyped(bad, "snatch", "kg").error!, /from 20 to 230 kg/, bad);
  assert.match(parseTyped("44", "backSquat", "lb").error!, /from 45 to 1100 lb/);
});

test("every accepted lb value survives being stored and read back", () => {
  for (const [l, lo, hi] of [["snatch", "45", "505"], ["cleanJerk", "45", "615"], ["backSquat", "45", "1100"]] as const)
    for (const v of [lo, hi]) { const kg = parseTyped(v, l, "lb").kg!; assert.equal(readTypedBests(JSON.stringify({ [l]: kg }))[l], kg, `${l} ${v}`); }
});

test("stored values are checked again when read", () => {
  assert.deepEqual(readTypedBests(null), {});
  assert.deepEqual(readTypedBests("{oops"), {});
  assert.deepEqual(readTypedBests('{"snatch":80,"cleanJerk":"100","backSquat":9999,"jerk":90}'), { snatch: 80 });
});

test("clean pulls use the typed clean & jerk when there is no clean best or a lower one", () => {
  const t = TEMPLATES.find((x) => x.id === "cj-volume")!;
  const p = buildSession(withoutClean(t, { cleanJerk: 100 }), { cleanJerk: 100 });
  assert.deepEqual(p.items.map((i) => i.lift), ["cleanJerk", "jerk", "cleanPull"]);
  assert.equal(p.items[2].baseLift, "cleanJerk"); assert.equal(p.items[2].sets[0].load, 100);
  assert.deepEqual(p.missing, ["frontSquat"]);
  assert.equal(withoutClean(t, { cleanJerk: 100, clean: 105 }), t);
  assert.equal(withoutClean(t, { cleanJerk: 100, clean: 100 }), t);
  assert.equal(withoutClean(t, { clean: 60 }), t);
  assert.equal(buildSession(withoutClean(t, { cleanJerk: 100, clean: 60 }), { cleanJerk: 100, clean: 60 }).items[2].sets[0].load, 100);
  assert.equal(t.items[3].of, "clean"); // the shared template is not changed
});

test("a typed session posts every lift of the plan, with Hevy's own ids, and names a lift without one", () => {
  const p = buildSession(TEMPLATES[0], { snatch: 80, backSquat: 140 });
  const cat = [{ id: "S1", title: "Snatch" }, { id: "P1", title: "Snatch Pull" }, { id: "Q1", title: "Squat (Barbell)" }];
  const full = routinePayload(p, templateIdsFromCatalog(cat), undefined, "typed");
  assert.deepEqual(full.body.routine.exercises.map((e) => e.exercise_template_id), ["S1", "P1", "Q1"]);
  assert.equal(full.body.routine.notes, "typed"); assert.deepEqual(full.skipped, []);
  assert.deepEqual(routinePayload(p, templateIdsFromCatalog(cat.slice(0, 1))).skipped, ["snatchPull", "backSquat"]);
});
