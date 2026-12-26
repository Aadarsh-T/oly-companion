import { test } from "node:test";
import assert from "node:assert/strict";
import { weakLinkModel } from "../src/core/weaklink.ts";
import { sampleWorkouts } from "../src/demo/sampleLifter.ts";

const END = new Date("2026-12-20T20:00:00Z");

test("sample lifter: snatch verdict with evidence and a make rate", () => {
  const m = weakLinkModel(sampleWorkouts(END), END);
  assert.equal(m.limiter, "snatch");
  assert.equal(m.thin, false);
  assert.match(m.verdict, /^Strength is there\. Your snatch is behind/);
  assert.ok(!/[-!]/.test(m.verdict), "no hyphens or exclamation marks in copy");
  const sn = m.bests.find((b) => b.lift === "snatch")!;
  assert.equal(sn.recent!.weightKg, 82);
  assert.ok(sn.makeRate && sn.makeRate.rate! > 0.4 && sn.makeRate.rate! < 1);
  assert.equal(m.bests[0].lift, "snatch");
});

test("empty and thin histories", () => {
  const e = weakLinkModel([], END);
  assert.equal(e.thin, true);
  assert.match(e.verdict, /no snatch or clean & jerk in your last 12 weeks/);
  const one = weakLinkModel([{ id: "1", title: "t", start_time: "2026-12-01T10:00:00Z",
    exercises: [{ index: 0, title: "Snatch", exercise_template_id: "x", sets: [{ index: 0, type: "normal", weight_kg: 70, reps: 1 }] }] }], END);
  assert.equal(one.thin, true);
  assert.match(one.verdict, /Log a clean & jerk, or a clean and a back squat/);
  // old data only: outside the window
  const old = weakLinkModel(sampleWorkouts(new Date("2025-06-01T00:00:00Z")), END);
  assert.equal(old.thin, true);
  assert.ok(old.bests.find((b) => b.lift === "snatch")!.allTime);
});

test("a ratio just outside its range is called a close call, not a diagnosis", () => {
  const mk = (id: string, title: string, kg: number) => ({ id, title: id, start_time: "2026-12-01T10:00:00Z",
    exercises: [{ index: 0, title, exercise_template_id: "x", sets: [{ index: 0, type: "normal", weight_kg: kg, reps: 1 }] }] });
  const m = weakLinkModel([mk("a", "Snatch", 84), mk("b", "Clean and Jerk", 108), mk("c", "Back Squat", 148)] as any, END);
  assert.equal(m.limiter, "snatch");
  assert.match(m.verdict, /^Close call: snatch \/ clean & jerk is only 0\.2 points under/);
  assert.match(m.verdict, /may be one reason/);
  assert.ok(!/Strength is there/.test(m.verdict));
});
