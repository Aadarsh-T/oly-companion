import { test } from "node:test";
import assert from "node:assert/strict";
import { sinclairModel, bodyweightAt } from "../src/core/sinclairModel.ts";
import { sinclairTotal, SINCLAIR } from "../src/core/sinclair.ts";
import { sampleWorkouts } from "../src/demo/sampleLifter.ts";
const END = new Date("2026-12-20T20:00:00Z");

test("sinclair blocks: totals from best snatch + best C&J per 4 weeks", () => {
  const m = sinclairModel(sampleWorkouts(END), END, { sex: "men", manualKg: 80.6 });
  assert.ok(m.blocks.length >= 4);
  const cur = m.current!;
  assert.equal(cur.totalKg, cur.snatch!.weightKg + cur.cj!.weightKg);
  assert.equal(cur.bwSource, "manual");
  assert.ok(Math.abs(cur.sinclair! - sinclairTotal(cur.totalKg!, 80.6, SINCLAIR.men)) < 1e-9);
  for (let i = 1; i < m.blocks.length; i++) assert.ok(m.blocks[i].end > m.blocks[i - 1].end);
});

test("sinclair: Hevy bodyweight wins over manual, nearest earlier measurement", () => {
  const ms = [{ date: "2026-10-01", kg: 82 }, { date: "2026-12-01", kg: 80.1 }, { date: "2026-12-30", kg: 79 }];
  assert.equal(bodyweightAt(ms, END), 80.1);
  assert.equal(bodyweightAt(ms, new Date("2026-09-01")), null);
  const m = sinclairModel(sampleWorkouts(END), END, { sex: "women", manualKg: 70, measurements: ms });
  assert.equal(m.current!.bwKg, 80.1);
  assert.equal(m.current!.bwSource, "hevy");
  assert.equal(m.current!.bwDate, "2026-12-01");
  assert.equal(sinclairModel(sampleWorkouts(END), END, { sex: "men", manualKg: 70 }).current!.bwDate, null);
});

test("sinclair: no snatch -> note, no totals; no bodyweight -> no score", () => {
  const m = sinclairModel([], END, { sex: "men" });
  assert.equal(m.blocks.length, 0);
  assert.match(m.note, /snatch and a clean & jerk/);
  const m2 = sinclairModel(sampleWorkouts(END), END, { sex: "men" });
  assert.equal(m2.current!.sinclair, null);
});
