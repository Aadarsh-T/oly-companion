import { test } from "node:test";
import assert from "node:assert/strict";
import { tabPrints, tabDot, parsePrints } from "../src/core/tabdot.ts";
import { sampleWorkouts } from "../src/demo/sampleLifter.ts";

const END = new Date("2026-12-20T12:00:00Z");
test("tab dot: none on first visit, one on a changed tab, cleared when opened", () => {
  const old = tabPrints(sampleWorkouts(new Date(END.getTime() - 14 * 864e5)), END);
  const cur = tabPrints(sampleWorkouts(END), END);
  const first = tabDot({}, old, "weak");
  assert.equal(first.dot, null);
  assert.deepEqual(Object.keys(first.next).sort(), ["sinclair", "weak", "zones"]);
  assert.equal(tabDot(first.next, old, "weak").dot, null); // nothing changed
  const changed = (["weak", "zones", "sinclair"] as const).filter((k) => old[k] !== cur[k]);
  assert.ok(changed.length > 0, "two more weeks of training change something");
  const r = tabDot(first.next, cur, "session");
  assert.equal(r.dot, changed[0]); // at most one dot: the first changed tab
  const opened = tabDot(r.next, cur, changed[0]);
  assert.notEqual(opened.dot, changed[0]); // opening clears it
  assert.equal(opened.next[changed[0]], cur[changed[0]]);
  assert.deepEqual(parsePrints("not json"), {});
  assert.deepEqual(parsePrints("[1]"), {});
});
