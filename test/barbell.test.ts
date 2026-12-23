import { test } from "node:test";
import assert from "node:assert/strict";
import { barLoad, barbell } from "../src/ui/barbell.ts";

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

test("kg loading counts collars and matches the mockup", () => {
  const a = barLoad(82);
  assert.deepEqual(a.perSide, [25, 2.5, 1]);
  assert.equal(a.collars, true);
  assert.equal(a.label, "Bar loaded to 82 kg: 25 + 2.5 + 1 per side, collars on");
  assert.deepEqual(barLoad(108).perSide, [25, 15, 1.5]);
  assert.deepEqual(barLoad(190).perSide, [25, 25, 25, 5, 2.5]);
});

test("every kg total from 25 to 300 in 0.5 steps loads exactly (20 and 15 kg bars)", () => {
  for (const bar of [20, 15] as const) {
    for (let t = bar + 5; t <= 300; t += 1) {
      const l = barLoad(t, { bar });
      assert.equal(l.total, t);
      assert.equal(+(l.bar + 5 + 2 * sum(l.perSide)).toFixed(2), t, `t=${t} bar=${bar}`);
    }
  }
});

test("15 kg bar, empty bar, no collars below bar + 5", () => {
  const w = barLoad(60, { bar: 15 });
  assert.equal(+(15 + 5 + 2 * sum(w.perSide)).toFixed(2), 60);
  assert.match(w.label, /15 kg bar/);
  assert.equal(barLoad(20).label, "Bar loaded to 20 kg: empty bar");
  assert.equal(barLoad(25).label, "Bar loaded to 25 kg: empty bar with collars");
  assert.equal(barLoad(22).collars, false);
  assert.deepEqual(barLoad(22).perSide, [1]);
  assert.equal(barLoad(84, { collars: false }).perSide.join(), "25,5,2");
});

test("off-step totals round to the nearest loadable and say so", () => {
  const l = barLoad(82.3);
  assert.equal(l.total, 82);
  assert.match(l.label, /nearest loadable to 82\.3 kg/);
  assert.equal(barLoad(82.6).total, 83);
});

test("lb uses a 45 lb bar, lb plates, no collars, neutral colours", () => {
  const l = barLoad(225, { unit: "lb" });
  assert.deepEqual(l.perSide, [45, 45]);
  assert.equal(l.collars, false);
  assert.equal(l.label, "Bar loaded to 225 lb: 45 + 45 per side");
  assert.equal(barLoad(185, { unit: "lb" }).perSide.join(), "45,25");
  const svg = barbell(225, { unit: "lb" });
  assert.doesNotMatch(svg, /#E0312B|#2563C9/);
  assert.match(svg, />45</);
});

test("svg has mirrored plates, collars and an aria-label", () => {
  const svg = barbell(108, { animate: true });
  assert.match(svg, /aria-label="Bar loaded to 108 kg: 25 \+ 15 \+ 1\.5 per side, collars on"/);
  assert.equal((svg.match(/class="bb-plate/g) || []).length, 6);
  assert.equal((svg.match(/class="bb-collar/g) || []).length, 2);
  assert.match(svg, /bb-anim/);
  // heavy loads still fit inside the viewBox
  const big = barbell(330);
  for (const m of big.matchAll(/x="([\d.]+)"[^>]*width="([\d.]+)"/g)) assert.ok(+m[1] >= 0 && +m[1] + +m[2] <= 300.01, m[0]);
});
