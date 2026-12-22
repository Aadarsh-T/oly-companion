// "Since your last visit" (UX.md returning users): a small snapshot kept in this browser, compared on the next visit.
// Shown only when something real changed: a heavier all-time best on a tracked lift, new workouts, or a new verdict.
import type { WeakLinkModel } from "./weaklink.ts";
import { LIFT_LABEL, type LiftKey } from "./lifts.ts";

export interface Snapshot { t: number; n: number; verdict: string; best: Partial<Record<LiftKey, number>> }
const TRACKED: LiftKey[] = ["snatch", "cleanJerk", "clean", "jerk", "frontSquat", "backSquat"];

export function snapshot(m: WeakLinkModel, workouts: number, now: number): Snapshot {
  const best: Partial<Record<LiftKey, number>> = {};
  for (const b of m.bests) if (TRACKED.includes(b.lift) && b.allTime && !b.allTime.estFrom) best[b.lift] = b.allTime.weightKg;
  return { t: now, n: workouts, verdict: m.verdict, best };
}

export function parseSnapshot(raw: string | null): Snapshot | null {
  try {
    const s = raw ? JSON.parse(raw) : null;
    return s && typeof s.t === "number" && typeof s.n === "number" && typeof s.verdict === "string" && s.best && typeof s.best === "object" ? s : null;
  } catch { return null; }
}

/** One plain sentence, or null when nothing changed. w formats kg in the display unit. */
export function sinceText(prev: Snapshot, cur: Snapshot, w: (kg: number) => string, unit: string, day: (iso: string) => string): string | null {
  const parts: string[] = [];
  for (const k of TRACKED) {
    const a = prev.best[k], b = cur.best[k];
    if (b !== undefined && (a === undefined || b - a >= 0.5)) {
      parts.push(`${LIFT_LABEL[k].toLowerCase()} best ${w(b)} ${unit}${a !== undefined ? ` (+${w(b - a)})` : " (first)"}`);
    }
  }
  const nNew = cur.n - prev.n;
  if (nNew > 0) parts.push(`${nNew} new workout${nNew === 1 ? "" : "s"}`);
  if (prev.verdict !== cur.verdict) parts.push("the verdict changed");
  if (!parts.length) return null;
  return `Since ${day(new Date(prev.t).toISOString())}: ${parts.join(", ")}.`;
}
