import { test } from "node:test";
import assert from "node:assert/strict";
import { zonesModel } from "../src/core/zonesModel.ts";
import { sampleWorkouts } from "../src/demo/sampleLifter.ts";

const END = new Date("2026-12-20T20:00:00Z");

test("zones per session against Prilepin, sample lifter", () => {
  const m = zonesModel(sampleWorkouts(END), END, 4);
  const sn = m.lifts.find((l) => l.lift === "snatch")!;
  assert.equal(sn.bestKg, 82);
  const z90 = sn.cells.find((c) => c.zone === "90+")!;
  assert.ok(z90.sessions > 0 && z90.medianReps! >= 1);
  for (const c of sn.cells) {
    if (c.medianReps === null) assert.equal(c.status, "none");
    assert.equal(c.sets.reduce((a, s) => a + s.reps, 0), c.totalReps);
  }
  const m8 = zonesModel(sampleWorkouts(END), END, 8);
  assert.ok(m8.lifts[0].cells.reduce((a, c) => a + c.totalReps, 0) >= m.lifts[0].cells.reduce((a, c) => a + c.totalReps, 0));
});

test("zones empty state", () => {
  const m = zonesModel([], END, 4);
  assert.equal(m.lifts.length, 0);
  assert.match(m.note, /last 4 weeks/);
});

import { zonesVerdict, mainLift } from "../src/core/zonesModel.ts";
test("training load sentence: states what was done, with counts that add up, and never prescribes (review 2026-12-26, H6)", () => {
  const m = zonesModel(sampleWorkouts(END), END, 4), v = zonesVerdict(m);
  const [, heavy, all, pc] = v.match(/^In the last 4 weeks, (\d+) of your (\d+) .* working reps \((\d+)%\) were at 80% of your best or more\.$/)!.map(Number);
  const oly = m.lifts.filter((l) => ["snatch", "cleanJerk", "clean"].includes(l.lift)).flatMap((l) => l.cells);
  assert.equal(all, oly.reduce((a, c) => a + c.totalReps, 0));
  assert.equal(heavy, oly.filter((c) => c.zone === "80-90" || c.zone === "90+").reduce((a, c) => a + c.totalReps, 0));
  assert.equal(pc, Math.round((heavy / all) * 100));
  assert.doesNotMatch(v, /add|light|heavy|should|fewer|Prilepin/i);
  assert.match(zonesVerdict(zonesModel([], END, 4)), /^No /);
});
test("the picture shows the Olympic lift with the most reps; none without Olympic lifts", () => {
  const m = zonesModel(sampleWorkouts(END), END, 4), n = (l: typeof m.lifts[0]) => l.cells.reduce((a, c) => a + c.totalReps, 0);
  assert.ok(m.lifts.filter((l) => ["snatch", "cleanJerk", "clean"].includes(l.lift)).every((l) => n(l) <= n(mainLift(m)!)));
  assert.equal(mainLift(zonesModel([], END, 4)), null);
});
