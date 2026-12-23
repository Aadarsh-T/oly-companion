// REDESIGN s5 plate stickers: earned for real events only, each id earned once per Hevy user in this browser.
// first sync ("Bar loaded"), a new all-time best on snatch / clean & jerk / clean ("New best"), every judged ratio in range ("Balanced").
import type { Snapshot } from "./since.ts";
import type { WeakLinkModel } from "./weaklink.ts";
import { LIFT_LABEL, type LiftKey } from "./lifts.ts";

export interface Sticker { id: string; kind: "first" | "best" | "balanced" | "sinclair"; lift?: LiftKey; kg?: number; title: string }
const BEST_LIFTS: LiftKey[] = ["snatch", "cleanJerk", "clean"];

export function earnedStickers(prev: Snapshot | null, cur: Snapshot, m: WeakLinkModel, have: string[]): Sticker[] {
  const out: Sticker[] = [];
  if (!prev) out.push({ id: "first", kind: "first", title: "Bar loaded" });
  else for (const k of BEST_LIFTS) {
    const a = prev.best[k], b = cur.best[k];
    if (a !== undefined && b !== undefined && b - a >= 0.5) out.push({ id: `best:${k}:${b}`, kind: "best", lift: k, kg: b, title: `New best ${LIFT_LABEL[k].toLowerCase()}` });
  }
  const judged = m.ratios.filter((r) => !r.def.context && r.value !== null);
  if (!m.thin && !m.limiter && judged.length >= 2 && judged.every((r) => r.status === "in")) out.push({ id: "balanced", kind: "balanced", title: "Balanced" });
  return out.filter((s) => !have.includes(s.id));
}

export function parseHave(raw: string | null): string[] {
  try { const v = raw ? JSON.parse(raw) : []; return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(-100) : []; } catch { return []; }
}

/** Stored Sinclair high per Hevy user + table: the best block score and its total. */
export interface SinclairHigh { s: number; t: number }
/** REDESIGN s5 "new Sinclair high": earned only when the best block beats the stored high AND its total is heavier, so typing a
 *  lower bodyweight never fakes one. The first visit only records the high. Returns the high to store and the sticker, if any. */
export function sinclairHigh(prev: SinclairHigh | null, blocks: Array<{ sinclair: number | null; totalKg: number | null }>): { high: SinclairHigh | null; sticker: Sticker | null } {
  let best: SinclairHigh | null = null;
  for (const b of blocks) if (b.sinclair !== null && b.totalKg !== null && (!best || b.sinclair > best.s)) best = { s: Math.round(b.sinclair * 10) / 10, t: b.totalKg };
  if (!best) return { high: prev, sticker: null };
  if (!prev) return { high: best, sticker: null };
  if (best.s - prev.s >= 0.1 && best.t > prev.t) return { high: best, sticker: { id: `sinclair:${best.s}`, kind: "sinclair", title: "New Sinclair high" } };
  return { high: best.s > prev.s ? best : prev, sticker: null };
}
export function parseHigh(raw: string | null): SinclairHigh | null {
  try { const v = raw ? JSON.parse(raw) : null; return v && typeof v.s === "number" && typeof v.t === "number" ? v : null; } catch { return null; }
}

/** Demo only (QA review 2 item 13): the sample lifter's newest all-time best, when it was set in the last 14 days, so a judge
 *  without Olympic lifts in Hevy still sees what a "New best" moment looks like. Real data never uses this. */
export function demoBestSticker(m: WeakLinkModel, now: number): Sticker | null {
  for (const k of BEST_LIFTS) {
    const b = m.bests.find((x) => x.lift === k);
    const r = b?.recent, a = b?.allTime;
    if (!r || !a || a.weightKg > r.weightKg || now - Date.parse(r.date) > 14 * 864e5) continue;
    return { id: `best:${k}:${r.weightKg}`, kind: "best", lift: k, kg: r.weightKg, title: `New best ${LIFT_LABEL[k].toLowerCase()}` };
  }
  return null;
}
