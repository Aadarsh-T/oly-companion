import { test } from "node:test";
import assert from "node:assert/strict";
import { liftOf } from "../src/core/lifts.ts";
import { collectSets, currentBests, makeRate } from "../src/core/bests.ts";
import { roundToPlates, KG_PLATES, LB_PLATES, platesFor } from "../src/core/plates.ts";
import { zoneReps, zoneOf } from "../src/core/zones.ts";
import { sinclairCoef, sinclairTotal, SINCLAIR, SINCLAIR_2017, SINCLAIR_2021 } from "../src/core/sinclair.ts";
import { evalRatios, weakLink } from "../src/core/ratios.ts";
import type { HevyWorkout } from "../src/core/types.ts";

test("lift matching by Hevy title", () => {
  assert.equal(liftOf("Snatch"), "snatch");
  assert.equal(liftOf("Power Snatch"), "powerSnatch");
  assert.equal(liftOf("Hang Snatch"), "hangSnatch");
  assert.equal(liftOf("Clean and Jerk"), "cleanJerk");
  assert.equal(liftOf("Clean & Jerk"), "cleanJerk");
  assert.equal(liftOf("Clean"), "clean");
  assert.equal(liftOf("Power Clean"), "powerClean");
  assert.equal(liftOf("Split Jerk"), "jerk");
  assert.equal(liftOf("Front Squat"), "frontSquat");
  assert.equal(liftOf("Squat (Barbell)"), "backSquat");
  assert.equal(liftOf("Snatch Pull"), "snatchPull");
  assert.equal(liftOf("Overhead Squat"), "overheadSquat");
  assert.equal(liftOf("Bench Press (Barbell)"), null);
  assert.equal(liftOf("Goblet Squat"), null);
  assert.equal(liftOf("My oly thing", "C1", { C1: "snatch" }), "snatch");
  // Hevy-style equipment suffixes: barbell variants match, other equipment never does.
  assert.equal(liftOf("Front Squat (Barbell)"), "frontSquat");
  assert.equal(liftOf("Power Clean (Barbell)"), "powerClean");
  assert.equal(liftOf("Clean and Jerk (Barbell)"), "cleanJerk");
  assert.equal(liftOf("High Bar Squat"), "backSquat");
  assert.equal(liftOf("Snatch (Hang)"), "hangSnatch");
  assert.equal(liftOf("Power Snatch (Hang)"), "hangSnatch");
  assert.equal(liftOf("Power Clean (Hang)"), "hangClean");
  assert.equal(liftOf("Hang Power Snatch"), "hangSnatch");
  assert.equal(liftOf("Squat Jerk"), "jerk");
  assert.equal(liftOf("Squat Jerk (Barbell)"), "jerk");
  assert.equal(liftOf("Squat"), "backSquat");
  assert.equal(liftOf("Pause Front Squat"), "frontSquat");
  assert.equal(liftOf("Paused Back Squat"), "backSquat");
  assert.equal(liftOf("Pause Squat"), "backSquat");
  assert.equal(liftOf("Pause Snatch"), null);
  assert.equal(liftOf("Clean (Hang)"), "hangClean");
  assert.equal(liftOf("Clean (Hang, Barbell)"), "hangClean");
  assert.equal(liftOf("Hang Squat Clean"), "hangClean"); // QA 37
  assert.equal(liftOf("Hang Squat Snatch"), "hangSnatch");
  assert.equal(liftOf("High Hang Snatch"), "hangSnatch");
  assert.equal(liftOf("High Hang Clean"), "hangClean");
  assert.equal(liftOf("Snatch (High Hang)"), "hangSnatch");
  assert.equal(liftOf("Hang Clean Pull"), null); // a pull, not a hang clean
  assert.equal(liftOf("High Hang Snatch Pull"), null);
  assert.equal(liftOf("Power Clean Pull"), null); // QA 38: pulls never count as the lift
  assert.equal(liftOf("Power Snatch Pull"), null);
  assert.equal(liftOf("Snatch (High Hang) Pull"), null);
  assert.equal(liftOf("Power Clean (Hang) Pull"), null);
  assert.equal(liftOf("Power Clean"), "powerClean");
  assert.equal(liftOf("Power Snatch (Hang)"), "hangSnatch");
  for (const t of ["Front Squat (Dumbbell)", "Front Squat (Smith Machine)", "Front Squat (Kettlebell)", "Power Clean (Dumbbell)",
    "Hang Clean (Kettlebell)", "Power Snatch (Dumbbell)", "Hang Snatch (Dumbbell)", "Overhead Squat (Dumbbell)", "Dumbbell Snatch",
    "Snatch (Kettlebell)", "Squat (Smith Machine)", "Squat (Machine)", "Clean and Press", "Snatch Balance",
    "Overhead Squat (PVC)", "Snatch (Dowel)", "Broomstick Overhead Squat"]) {
    assert.equal(liftOf(t), null, t);
  }
  assert.equal(liftOf("Front Squat (Dumbbell)", "C2", { C2: "frontSquat" }), "frontSquat");
});

const W = (id: string, date: string, title: string, sets: Array<[string, number, number]>): HevyWorkout => ({
  id, title: "Session " + id, start_time: date,
  exercises: [{ index: 0, title, exercise_template_id: "x", sets: sets.map(([type, kg, reps], i) => ({ index: i, type, weight_kg: kg, reps })) }],
});

test("bests ignore warmups and misses; misses counted for make rate", () => {
  const ws = [
    W("a", "2026-10-01T10:00:00Z", "Snatch", [["warmup", 60, 2], ["normal", 80, 1], ["failure", 90, 0], ["normal", 87, 1]]),
    W("b", "2026-06-01T10:00:00Z", "Snatch", [["normal", 92, 1]]),
    W("c", "2026-11-20T10:00:00Z", "Front Squat", [["failure", 130, 3]]),
  ];
  const all = collectSets(ws);
  const b = currentBests(all, new Date("2026-12-01T00:00:00Z"));
  assert.equal(b.get("snatch")!.recent!.weightKg, 87);
  assert.equal(b.get("snatch")!.allTime!.weightKg, 92);
  assert.equal(b.get("frontSquat")!.recent!.weightKg, 130); // failure on a squat = reps to failure, still made
  const mr = makeRate(all.get("snatch")!, 87, new Date("2026-09-01T00:00:00Z"));
  assert.deepEqual([mr.made, mr.missed], [2, 1]); // 80 and 87 made (both >= 85% of 87), the 90 miss counts
});

test("a loaded 0 rep normal set on an Olympic lift is a miss; on a squat it is ignored", () => {
  const all = collectSets([
    W("a", "2026-11-01T10:00:00Z", "Clean and Jerk", [["normal", 100, 1], ["normal", 105, 0]]),
    W("b", "2026-11-02T10:00:00Z", "Back Squat", [["normal", 160, 0]]),
  ]);
  assert.equal(all.get("cleanJerk")!.missed.length, 1);
  assert.equal(all.get("cleanJerk")!.made.length, 1);
  assert.equal(all.get("backSquat")!.made.length + all.get("backSquat")!.missed.length, 0);
});

test("plate rounding kg and lb", () => {
  assert.equal(roundToPlates(87.3, KG_PLATES).total, 87);
  assert.equal(roundToPlates(87.5, KG_PLATES).total, 87);   // tie rounds down
  assert.equal(roundToPlates(87.6, KG_PLATES).total, 88);
  assert.deepEqual(platesFor(87, KG_PLATES), [25, 5, 2.5, 1]);
  assert.deepEqual(platesFor(108, KG_PLATES), [25, 15, 2.5, 1.5]);
  assert.equal(roundToPlates(10, KG_PLATES).total, 20);    // never below the bar
  assert.equal(roundToPlates(223, LB_PLATES).total, 225);
  assert.deepEqual(roundToPlates(223, LB_PLATES).perSide, [45, 45]);
});

test("Prilepin zones", () => {
  assert.equal(zoneOf(0.69).key, "<70");
  assert.equal(zoneOf(0.70).key, "70-80");
  assert.equal(zoneOf(0.95).key, "90+");
  const s = (kg: number, reps: number, d = "2026-11-10T00:00:00Z") =>
    ({ workoutId: "w", workoutTitle: "t", date: d, exerciseIndex: 0, setIndex: 0, weightKg: kg, reps });
  const z = zoneReps([s(40, 5), s(70, 3), s(80, 2), s(90, 1), s(90, 1, "2025-01-01T00:00:00Z")], 100,
    new Date("2026-11-01T00:00:00Z"), new Date("2026-12-01T00:00:00Z"));
  assert.equal(z["<70"].reps, 0); // 40% is below the 50% floor
  assert.equal(z["70-80"].reps, 3);
  assert.equal(z["80-90"].reps, 2);
  assert.equal(z["90+"].reps, 1);
});

test("Sinclair coefficient", () => {
  assert.equal(sinclairCoef(202, SINCLAIR.men), 1);
  assert.equal(sinclairCoef(SINCLAIR.women.b, SINCLAIR.women), 1);
  // independent recomputation of the formula at 81 kg men
  const c = Math.pow(10, 0.700767819 * Math.log10(81 / 201.159) ** 2);
  assert.ok(Math.abs(sinclairCoef(81, SINCLAIR.men) - c) < 1e-12);
  assert.ok(sinclairCoef(55, SINCLAIR.women) > sinclairCoef(71, SINCLAIR.women));
  assert.ok(Math.abs(sinclairTotal(195, 81, SINCLAIR.men) - 195 * c) < 1e-9);
  assert.ok(Number.isNaN(sinclairCoef(0, SINCLAIR.men)));
  // Published coefficients, Quebec federation charts 2021-2024 (men 60..110 kg, women 48..86 kg)
  const men: Array<[number, number]> = [[60, 1.538466], [65, 1.453435], [71, 1.371465], [79, 1.286877], [88, 1.215504], [94, 1.178066], [110, 1.105536]];
  const women: Array<[number, number]> = [[48, 1.589198], [53, 1.473629], [58, 1.38385], [63, 1.312714], [69, 1.245379], [77, 1.177587], [86, 1.122306]];
  for (const [bw, k] of men) assert.ok(Math.abs(sinclairCoef(bw, SINCLAIR_2021.men) - k) < 5e-7, `men ${bw}`);
  for (const [bw, k] of women) assert.ok(Math.abs(sinclairCoef(bw, SINCLAIR_2021.women) - k) < 5e-7, `women ${bw}`);
  // Published coefficients, Alberta WA tables 2025-2028 (current cycle; spot rows from 1,693 men / 1,361 women rows)
  const men25: Array<[number, number]> = [[32, 2.796968], [61, 1.542357], [73, 1.367106], [89, 1.224311], [109, 1.121052], [150, 1.026556]];
  const women25: Array<[number, number]> = [[28, 2.494911], [55, 1.417831], [61.9, 1.320021], [81, 1.156589], [102, 1.068105]];
  for (const [bw, k] of men25) assert.ok(Math.abs(sinclairCoef(bw, SINCLAIR.men) - k) < 1e-6, `men25 ${bw}`);
  for (const [bw, k] of women25) assert.ok(Math.abs(sinclairCoef(bw, SINCLAIR.women) - k) < 1e-6, `women25 ${bw}`);
  assert.equal(SINCLAIR.men.cycle, "2025-2028");
  // Wikipedia worked example (2017-2020 men's table): 61.9 kg -> 1.4257315812
  assert.ok(Math.abs(sinclairCoef(61.9, SINCLAIR_2017.men) - 1.4257315812) < 1e-8);
});

test("ratios and weak link", () => {
  const r = (kg: number) => ({ workoutId: "w", workoutTitle: "t", date: "2026-11-10T00:00:00Z", exerciseIndex: 0, setIndex: 0, weightKg: kg, reps: 1 });
  const by = (m: Array<[string, number]>) => Object.fromEntries(evalRatios(new Map(m.map(([k, v]) => [k, r(v)])) as any).map((x) => [x.def.id, x]));
  // Sample lifter: 80 / 108, clean 112, FS 125, BS 146
  let x = by([["snatch", 80], ["cleanJerk", 108], ["clean", 112], ["frontSquat", 125], ["backSquat", 146]]);
  assert.equal(x.sn_cj.status, "low");   // 74.1% < 78%
  assert.equal(x.cl_bs.status, "in");    // 76.7% in 74.1..80%
  assert.equal(x.cj_bs.status, "in");    // 74.0% <= 76.3%
  assert.equal(x.cj_fs.status, "in");    // 86.4% <= 95.2%
  assert.equal(x.fs_bs.status, "in");    // 85.6% in 80..90%
  assert.equal(weakLink(Object.values(x) as any)!.limiter, "snatch");
  // Squat limited lifter: C&J 120 off a 125 front squat and 140 back squat
  x = by([["snatch", 97], ["cleanJerk", 120], ["frontSquat", 125], ["backSquat", 140]]);
  assert.equal(x.sn_cj.status, "in");
  assert.equal(x.cj_fs.status, "high");
  assert.equal(x.cj_bs.status, "high");
  assert.equal(x.cl_bs.status, "missing");
  assert.equal(weakLink(Object.values(x) as any), null); // Takano's averages are context, not ceilings (review 2026-12-26, H3)
  x = by([["snatch", 97], ["cleanJerk", 120], ["clean", 124], ["backSquat", 140]]);
  assert.equal(weakLink(Object.values(x) as any)!.limiter, "backSquat"); // clean / back squat 88.6% vs Everett's 80%
  // Balanced: nothing to flag
  x = by([["snatch", 87], ["cleanJerk", 108]]);
  assert.equal(weakLink(Object.values(x) as any), null);
  // Front squat / back squat out of range is shown but never becomes the weak link
  x = by([["snatch", 87], ["cleanJerk", 108], ["frontSquat", 120], ["backSquat", 160]]);
  assert.equal(x.fs_bs.status, "low");   // 75% < 80% (C&J/FS 90%, C&J/BS 67.5% both fine)
  assert.equal(weakLink(Object.values(x) as any), null);
});

test("weak link summary text", async () => {
  const { weakLinkModel, summaryText } = await import("../src/core/weaklink.ts");
  const { sampleWorkouts } = await import("../src/demo/sampleLifter.ts");
  const now = new Date("2026-12-20T12:00:00Z");
  const m = weakLinkModel(sampleWorkouts(now), now);
  const t = summaryText(m, { w: (k) => String(Math.round(k)), unit: "kg", day: (iso) => iso.slice(0, 10) });
  assert.match(t, /^Weak link, last 12 weeks \(kg\)\n/);
  assert.ok(t.includes(m.verdict));
  assert.match(t, /\nSnatch \d+ \(\d{4}-\d\d-\d\d/);
  assert.match(t, /Snatch \/ clean & jerk \d+\.\d% \(range 78\.0%-83\.0%, (below|in range|above)\)/);
  assert.match(t, /Clean & jerk \/ front squat [\d.]+% est\. \(range up to 95\.2%, squat at or above the elite average\)/); // FS logged as triples only
  assert.match(t, /Clean & jerk \/ back squat [\d.]+% \(range/);                                // BS has a real single
  assert.match(t, /est\. = squat 1 rep max estimated from a set of 2 to 5 reps \(Epley\)/);
  assert.ok(!/undefined|NaN|null/.test(t));
  // Sample lifter cleans 111 but C&Js 108: plain-data jerk line, in the model and in the copy text
  assert.deepEqual(m.cleanOverCj, { cleanKg: 111, cjKg: 108 });
  assert.match(t, /best clean \(111 kg\) is heavier than your best clean & jerk \(108 kg\)/);
});

test("squat 1 rep max estimate (Epley, 2 to 5 reps)", async () => {
  const { e1rmKg, bestE1rm } = await import("../src/core/bests.ts");
  const r = (kg: number, reps: number, d = "2026-12-01") => ({ workoutId: "w", workoutTitle: "t", date: d + "T00:00:00Z", exerciseIndex: 0, setIndex: 0, weightKg: kg, reps });
  assert.equal(e1rmKg(r(100, 1)), 100);
  assert.ok(Math.abs(e1rmKg(r(100, 3))! - 110) < 1e-9);
  assert.equal(e1rmKg(r(100, 6)), null);                 // too many reps to estimate
  const b = bestE1rm([r(100, 3), r(105, 1), r(120, 8)])!;  // 110 est beats the 105 single; 8s ignored
  assert.ok(Math.abs(b.weightKg - 110) < 1e-9);
  assert.deepEqual(b.estFrom, { weightKg: 100, reps: 3 });
  const c = bestE1rm([r(100, 3), r(110, 1)])!;              // tie: the real single wins
  assert.equal(c.estFrom, undefined);
  assert.equal(c.weightKg, 110);
});
