import type { SetRef } from "./types.ts";

// Prilepin's table as printed by Scott Bird, Straight to the Bar (2005); caveats from Greg Everett, Catalyst Athletics (2019).
// Quotes in ../../../RATIOS.md. Descriptive data from snatch and C&J training logs, so only Olympic lifts get a verdict.
export interface Zone { key: string; lo: number; hi: number; repsPerSet: [number, number]; total: [number, number]; optimal: number }
export const PRILEPIN: Zone[] = [
  { key: "<70", lo: 0, hi: 0.70, repsPerSet: [3, 6], total: [18, 30], optimal: 24 },
  { key: "70-80", lo: 0.70, hi: 0.80, repsPerSet: [3, 6], total: [12, 24], optimal: 18 },
  { key: "80-90", lo: 0.80, hi: 0.90, repsPerSet: [2, 4], total: [10, 20], optimal: 15 },
  { key: "90+", lo: 0.90, hi: Infinity, repsPerSet: [1, 2], total: [4, 10], optimal: 7 },
];

export function zoneOf(pct: number): Zone {
  for (const z of PRILEPIN) if (pct < z.hi) return z;
  return PRILEPIN[PRILEPIN.length - 1];
}

/** Reps per zone (as % of `bestKg`) for sets between `since` and `until`. Sets below 50% are left out as warm up weight. */
export function zoneReps(sets: SetRef[], bestKg: number, since: Date, until: Date, floor = 0.5) {
  const counts: Record<string, { reps: number; sets: SetRef[] }> = {};
  for (const z of PRILEPIN) counts[z.key] = { reps: 0, sets: [] };
  for (const s of sets) {
    const t = Date.parse(s.date);
    if (t < since.getTime() || t > until.getTime()) continue;
    const pct = s.weightKg / bestKg;
    if (pct < floor) continue;
    const c = counts[zoneOf(pct).key];
    c.reps += s.reps; c.sets.push(s);
  }
  return counts;
}
