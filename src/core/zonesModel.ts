// Screen 2 model: "was my last block too heavy or too light?"
// Prilepin's ranges are TOTAL REPS PER SESSION for one lift in one zone, so we compare per session: for every session
// that had work in a zone, its reps there; then the median across those sessions against the range.
import { collectSets, maxBests, WEEK_MS } from "./bests.ts";
import { LIFT_LABEL, type LiftKey } from "./lifts.ts";
import { PRILEPIN, zoneOf } from "./zones.ts";
import type { HevyWorkout, SetRef } from "./types.ts";

export interface ZoneCell { zone: string; sessions: number; totalReps: number; medianReps: number | null;
  range: [number, number]; optimal: number; status: "none" | "under" | "in" | "over"; sets: SetRef[] }
export interface ZoneLift { lift: LiftKey; label: string; bestKg: number; best: SetRef; cells: ZoneCell[] }
export interface ZonesModel { weeks: number; lifts: ZoneLift[]; note: string }

const LIFTS: LiftKey[] = ["snatch", "cleanJerk", "clean", "frontSquat", "backSquat"];
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function zonesModel(workouts: HevyWorkout[], now: Date, weeks: 4 | 8 = 4, opts: { custom?: Record<string, LiftKey>; floor?: number } = {}): ZonesModel {
  const all = collectSets(workouts, opts.custom);
  // Percentages are of the best from the last 12 weeks, the same base as the weak link ratios (squats: estimated 1RM).
  const bests = maxBests(all, now, 12);
  const since = now.getTime() - weeks * WEEK_MS;
  const floor = opts.floor ?? 0.5;
  const lifts: ZoneLift[] = [];
  for (const lift of LIFTS) {
    const best = bests.get(lift)?.recent;
    if (!best) continue;
    const per = new Map<string, Map<string, { reps: number; sets: SetRef[] }>>(); // zone -> workout -> reps
    for (const s of all.get(lift)!.made) {
      const t = Date.parse(s.date);
      if (t < since || t > now.getTime()) continue;
      const pct = s.weightKg / best.weightKg;
      if (pct < floor) continue;
      const z = zoneOf(pct).key;
      const byW = per.get(z) ?? new Map(); per.set(z, byW);
      const cell = byW.get(s.workoutId) ?? { reps: 0, sets: [] }; byW.set(s.workoutId, cell);
      cell.reps += s.reps; cell.sets.push(s);
    }
    const cells: ZoneCell[] = PRILEPIN.map((z) => {
      const byW = [...(per.get(z.key)?.values() ?? [])];
      const reps = byW.map((c) => c.reps);
      const med = median(reps);
      const status = med === null ? "none" : med < z.total[0] ? "under" : med > z.total[1] ? "over" : "in";
      return { zone: z.key, sessions: byW.length, totalReps: reps.reduce((a, b) => a + b, 0), medianReps: med,
        range: z.total, optimal: z.optimal, status, sets: byW.flatMap((c) => c.sets) };
    });
    lifts.push({ lift, label: LIFT_LABEL[lift], bestKg: best.weightKg, best, cells });
  }
  const note = lifts.length ? "" : `No snatch, clean & jerk, clean or squat with a load in the last ${weeks} weeks.`;
  return { weeks, lifts, note };
}

/** Prilepin's figures come from the snatch and C&J only (Everett), so only these lifts are drawn against them. */
export const JUDGED: LiftKey[] = ["snatch", "cleanJerk", "clean"];
const ZLABEL: Record<string, string> = { "<70": "below 70%", "70-80": "70 to 79%", "80-90": "80 to 89%", "90+": "90% and up" };
export const zoneLabel = (k: string) => ZLABEL[k] ?? k;

/** One plain sentence: how much of the Olympic lifting was heavy. It states what was done and never says what to do: Prilepin's ranges are
 *  for a session spent in ONE zone, so a normal mixed session cannot be called short or long against them (review 2026-12-26, H6). */
export function zonesVerdict(m: ZonesModel): string {
  const judged = m.lifts.filter((l) => JUDGED.includes(l.lift));
  const reps = (zs?: string[]) => judged.reduce((a, l) => a + l.cells.reduce((b, c) => b + (!zs || zs.includes(c.zone) ? c.totalReps : 0), 0), 0);
  const all = reps(), heavy = reps(["80-90", "90+"]);
  if (!all) return m.note || `No snatch, clean & jerk or clean in the last ${m.weeks} weeks, so there is nothing to show.`;
  const names = judged.filter((l) => l.cells.some((c) => c.totalReps)).map((l) => l.label.toLowerCase());
  const list = names.length < 2 ? names.join("") : names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
  return `In the last ${m.weeks} weeks, ${heavy} of your ${all} ${list} working reps (${Math.round((heavy / all) * 100)}%) were at 80% of your best or more.`;
}

/** The Olympic lift with the most reps in the period: the one the screen draws. */
export function mainLift(m: ZonesModel): ZoneLift | null {
  const n = (l: ZoneLift) => l.cells.reduce((a, c) => a + c.totalReps, 0);
  return m.lifts.filter((l) => JUDGED.includes(l.lift) && n(l)).reduce<ZoneLift | null>((a, l) => (!a || n(l) > n(a) ? l : a), null);
}
