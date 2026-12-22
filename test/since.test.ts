import test from "node:test";
import assert from "node:assert/strict";
import { sinceText, parseSnapshot, type Snapshot } from "../src/core/since.ts";

const w = (n: number) => String(Math.round(n * 10) / 10);
const day = () => "Dec 15";
const base: Snapshot = { t: Date.parse("2026-12-15T10:00:00Z"), n: 40, verdict: "A", best: { snatch: 82, cleanJerk: 108 } };

test("since: nothing changed -> null", () => {
  assert.equal(sinceText(base, { ...base, t: base.t + 1e8 }, w, "kg", day), null);
});
test("since: new best, new workouts, verdict change", () => {
  const cur: Snapshot = { t: base.t + 1e8, n: 43, verdict: "B", best: { snatch: 84, cleanJerk: 108, backSquat: 150 } };
  assert.equal(sinceText(base, cur, w, "kg", day), "Since Dec 15: snatch best 84 kg (+2), back squat best 150 kg (first), 3 new workouts, the verdict changed.");
});
test("since: a lower best (deleted workout) is not news", () => {
  assert.equal(sinceText(base, { ...base, best: { snatch: 80, cleanJerk: 108 } }, w, "kg", day), null);
});
test("since: parse rejects junk", () => {
  assert.equal(parseSnapshot("{bad"), null);
  assert.equal(parseSnapshot(JSON.stringify({ t: "x" })), null);
  assert.deepEqual(parseSnapshot(JSON.stringify(base)), base);
});
