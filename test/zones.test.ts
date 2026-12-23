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

import { zonesVerdict } from "../src/core/zonesModel.ts";
test("zones verdict is one sentence and names a state", () => {
  const v = zonesVerdict(zonesModel(sampleWorkouts(END), END, 4));
  assert.match(v, /^(Heavy|Light|Mixed|Your heavy)/);
  assert.equal(zonesVerdict(zonesModel([], END, 4)).startsWith("No "), true);
});

import { zonesAction } from "../src/core/zonesModel.ts";
test("zones action line: one line, matches the verdict branch, empty when nothing judged", () => {
  const m = zonesModel(sampleWorkouts(END), END, 4);
  const a = zonesAction(m), v = zonesVerdict(m);
  assert.ok(a.length > 0 && !a.includes("\n"));
  if (v.startsWith("Heavy")) assert.ok(a.startsWith("To ease off"));
  if (v.startsWith("Light")) assert.ok(a.startsWith("For a heavy block"));
  if (v.startsWith("Mixed")) assert.ok(a.startsWith("For the "));
  assert.equal(zonesAction(zonesModel([], END, 4)), "");
});

import { zonesLiftLine, JUDGED } from "../src/core/zonesModel.ts";
test("zones lift line: one sentence per judged lift, names only off-range zones", () => {
  const m = zonesModel(sampleWorkouts(END), END, 4);
  for (const l of m.lifts.filter((x) => JUDGED.includes(x.lift))) {
    const { text, heavyOver } = zonesLiftLine(l);
    assert.ok(text.endsWith(".") && text.length < 200, text);
    const off = l.cells.filter((c) => c.status === "over" || c.status === "under").length;
    assert.equal(off === 0, /^Within|^No working/.test(text), text);
    assert.equal(heavyOver, l.cells.some((c) => c.status === "over" && (c.zone === "90+" || c.zone === "80-90")));
  }
});

test("zones lift line: contiguous top zones read 'and up'; over zones carry their reps", () => {
  const cell = (zone: string, status: "none" | "under" | "in" | "over", med: number | null) =>
    ({ zone, sessions: med ? 1 : 0, totalReps: med ?? 0, medianReps: med, range: ({ "<70": [18, 30], "70-80": [12, 24], "80-90": [10, 20], "90+": [4, 10] } as Record<string, [number, number]>)[zone], optimal: 1, status, sets: [] });
  const lift = (cs: ReturnType<typeof cell>[]) => ({ lift: "snatch" as const, label: "Snatch", bestKg: 80, best: {} as never, cells: cs });
  assert.equal(zonesLiftLine(lift([cell("<70", "in", 5), cell("70-80", "under", 2), cell("80-90", "under", 1), cell("90+", "under", 1)])).text,
    "Fewer reps than Prilepin at 70% and up, most at 80 to 89% (1 rep vs 10 to 20).");
  assert.equal(zonesLiftLine(lift([cell("<70", "under", 5), cell("70-80", "in", 9), cell("80-90", "under", 1), cell("90+", "in", 2)])).text,
    "Fewer reps than Prilepin at 80 to 89% and below 70%, most at 80 to 89% (1 rep vs 10 to 20).");
  const o = zonesLiftLine(lift([cell("<70", "in", 5), cell("70-80", "in", 9), cell("80-90", "in", 5), cell("90+", "over", 6)]));
  assert.equal(o.text, "More reps than Prilepin at 90% and up (6 reps a session).");
  assert.equal(o.heavyOver, true);
  assert.equal(o.shared, undefined);
  // QA 28 + polish 2: "most below 70%" (no "at"); shared clause + per-lift "Most short" parts.
  const b = zonesLiftLine(lift([cell("<70", "under", 4), cell("70-80", "under", 10), cell("80-90", "under", 8), cell("90+", "under", 3)]));
  assert.equal(b.text, "Fewer reps than Prilepin at 50% and up, most below 70% (4 reps vs 18 to 30).");
  assert.equal(b.shared, "Fewer reps than Prilepin at 50% and up");
  assert.equal(b.most, "Most short below 70% (4 reps vs 18 to 30).");
});
