import { test } from "node:test";
import assert from "node:assert/strict";
import { earnedStickers, parseHave, sinclairHigh, parseHigh } from "../src/core/stickers.ts";

const m = (over: any = {}) => ({ thin: false, limiter: "snatch", ratios: [], bests: [], verdict: "", windowWeeks: 12, cleanOverCj: null, ...over });
const snap = (best: any) => ({ t: 0, n: 1, verdict: "", best });

test("first sync earns Bar loaded once", () => {
  assert.deepEqual(earnedStickers(null, snap({}), m() as any, []).map((s) => s.id), ["first"]);
  assert.deepEqual(earnedStickers(null, snap({}), m() as any, ["first"]), []);
});

test("new best only on a real increase of an Olympic lift", () => {
  const s = earnedStickers(snap({ snatch: 80, backSquat: 140 }), snap({ snatch: 82, backSquat: 150 }), m() as any, []);
  assert.deepEqual(s.map((x) => x.id), ["best:snatch:82"]);
  assert.equal(s[0].title, "New best snatch");
  assert.deepEqual(earnedStickers(snap({ snatch: 82 }), snap({ snatch: 82 }), m() as any, []), []);
  assert.deepEqual(earnedStickers(snap({}), snap({ snatch: 82 }), m() as any, []), []); // first sighting is not a "new best"
});

test("balanced needs every judged ratio in range and no limiter", () => {
  const r = (status: string, context = false) => ({ def: { context }, value: 0.8, status });
  assert.deepEqual(earnedStickers(snap({}), snap({}), m({ limiter: null, ratios: [r("in"), r("in"), r("low", true)] }) as any, []).map((s) => s.id), ["balanced"]);
  assert.deepEqual(earnedStickers(snap({}), snap({}), m({ limiter: null, ratios: [r("in"), r("low")] }) as any, []), []);
  assert.deepEqual(parseHave("not json"), []);
  assert.deepEqual(parseHave('["first",3]'), ["first"]);
});

test("sinclair high: first visit records, heavier total earns, lower bodyweight alone does not", () => {
  const b = (sinclair: number | null, totalKg: number | null) => ({ sinclair, totalKg });
  assert.deepEqual(sinclairHigh(null, [b(240, 186), b(245.14, 190)]), { high: { s: 245.1, t: 190 }, sticker: null });
  const up = sinclairHigh({ s: 245.1, t: 190 }, [b(245.1, 190), b(248.3, 193)]);
  assert.equal(up.sticker?.id, "sinclair:248.3"); assert.deepEqual(up.high, { s: 248.3, t: 193 });
  const fake = sinclairHigh({ s: 245.1, t: 190 }, [b(249, 190)]);
  assert.equal(fake.sticker, null); assert.deepEqual(fake.high, { s: 249, t: 190 });
  assert.deepEqual(sinclairHigh({ s: 1, t: 1 }, [b(null, 190)]), { high: { s: 1, t: 1 }, sticker: null });
  assert.equal(parseHigh("junk"), null); assert.deepEqual(parseHigh('{"s":2,"t":3}'), { s: 2, t: 3 });
});

test("demo best sticker: the sample lifter's recent all-time snatch best", async () => {
  const { demoBestSticker } = await import("../src/core/stickers.ts");
  const { weakLinkModel } = await import("../src/core/weaklink.ts");
  const { sampleWorkouts, SAMPLE_PEAKS } = await import("../src/demo/sampleLifter.ts");
  const now = new Date("2026-12-22T12:00:00Z");
  const st = demoBestSticker(weakLinkModel(sampleWorkouts(now), now), now.getTime());
  assert.ok(st);
  assert.equal(st!.id, `best:snatch:${SAMPLE_PEAKS.snatch}`);
  // an old best (more than 14 days ago) is not a "new" best
  const set = { date: "2026-10-01T10:00:00Z", weightKg: 80, reps: 1 } as any;
  assert.equal(demoBestSticker(m({ bests: [{ lift: "snatch", recent: set, allTime: set }] }) as any, now.getTime()), null);
});
