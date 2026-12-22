import { test } from "node:test";
import assert from "node:assert/strict";
import { sampleWorkouts, SAMPLE_PEAKS } from "../src/demo/sampleLifter.ts";
import { collectSets, currentBests } from "../src/core/bests.ts";
import { weakLinkModel } from "../src/core/weaklink.ts";
import type { LiftKey } from "../src/core/lifts.ts";

const END = new Date("2026-12-20T20:00:00Z");

test("sample lifter is deterministic, newest first, and tells the snatch story", () => {
  const a = sampleWorkouts(END), b = sampleWorkouts(END);
  assert.deepEqual(a, b);
  assert.ok(a.length >= 50 && a.length <= 64, `count ${a.length}`);
  assert.ok(Date.parse(a[0].start_time) > Date.parse(a[a.length - 1].start_time));
  const all = collectSets(a);
  const bests = currentBests(all, END);
  const recent = new Map<LiftKey, any>([...bests].map(([k, v]) => [k, v.recent]));
  assert.equal(recent.get("cleanJerk").weightKg, SAMPLE_PEAKS.cleanJerk);
  assert.ok(recent.get("snatch").weightKg <= SAMPLE_PEAKS.snatch);
  // Real path: squats compared as (Epley estimated) 1 rep maxes
  const m = weakLinkModel(a, END);
  assert.equal(m.limiter, "snatch");
  assert.ok(m.ratios.every((r) => r.status !== "high"), "squats support the C&J");
  assert.ok(all.get("snatch")!.missed.length > 0, "some missed snatches for the make rate");
});
