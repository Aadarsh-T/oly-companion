import type { LiftKey } from "./lifts.ts";
import type { SetRef } from "./types.ts";

// Coaching ranges. Only SOURCED ranges are used (quotes + URLs in comps/hevy-labs/RATIOS.md). One sided checks use lo = 0.
export interface RatioDef { id: string; num: LiftKey; den: LiftKey; lo: number; hi: number; label: string; source: string;
  // which lift is the likely limiter when the ratio is below / above the range
  lowMeans: LiftKey; highMeans: LiftKey;
  // context only: shown with its band but never picked as the weak link (it says nothing about the competition lifts)
  context?: boolean }
export const RATIOS: RatioDef[] = [
  // Everett (Catalyst Athletics): "the snatch about 78-83% of the clean & jerk"
  { id: "sn_cj", num: "snatch", den: "cleanJerk", lo: 0.78, hi: 0.83, label: "Snatch / clean & jerk", source: "everett",
    lowMeans: "snatch", highMeans: "cleanJerk" },
  // Everett: "the back squat be about 125-135% of the clean" -> clean / back squat 1/1.35 .. 1/1.25
  { id: "cl_bs", num: "clean", den: "backSquat", lo: 1 / 1.35, hi: 1 / 1.25, label: "Clean / back squat", source: "everett",
    lowMeans: "clean", highMeans: "backSquat" },
  // Both Takano checks are context only: an average of elite lifters is not a ceiling, so passing it is not a weak link.
  // Takano: Soviet late 1970s data, best lifters' back squat averaged 131% of their C&J -> C&J / back squat <= 1/1.31
  { id: "cj_bs", num: "cleanJerk", den: "backSquat", lo: 0, hi: 1 / 1.31, label: "Clean & jerk / back squat", source: "takano",
    lowMeans: "cleanJerk", highMeans: "backSquat", context: true },
  // Takano: front squat intensities "calculated at 105% of the clean and jerk" (he prefers higher) -> C&J / front squat <= 1/1.05
  { id: "cj_fs", num: "cleanJerk", den: "frontSquat", lo: 0, hi: 1 / 1.05, label: "Clean & jerk / front squat", source: "takano",
    lowMeans: "cleanJerk", highMeans: "frontSquat", context: true },
  // Christian Bosse (coach): "The Back Squat to Front Squat ratio is somewhere between 80% – 90%" (high bar back squat,
  // same reps); Invictus (Nugent): "Front squat should be about 80% of your back squat." Context only.
  { id: "fs_bs", num: "frontSquat", den: "backSquat", lo: 0.80, hi: 0.90, label: "Front squat / back squat", source: "bosse",
    lowMeans: "frontSquat", highMeans: "backSquat", context: true },
];

export type RatioStatus = "low" | "in" | "high" | "missing";
export interface RatioResult { def: RatioDef; value: number | null; status: RatioStatus; num: SetRef | null; den: SetRef | null;
  estimated?: boolean }

export function evalRatios(bests: Map<LiftKey, SetRef | null>, defs = RATIOS): RatioResult[] {
  return defs.map((def) => {
    const n = bests.get(def.num) ?? null, d = bests.get(def.den) ?? null;
    if (!n || !d) return { def, value: null, status: "missing" as const, num: n, den: d };
    const v = n.weightKg / d.weightKg;
    const status: RatioStatus = v < def.lo - 1e-9 ? "low" : v > def.hi + 1e-9 ? "high" : "in";
    return { def, value: v, status, num: n, den: d, estimated: !!(n.estFrom || d.estFrom) };
  });
}

/** Pick the single weak link: the out of range ratio furthest (relative) from its range. Null if all in range / missing. */
export function weakLink(results: RatioResult[]): { ratio: RatioResult; limiter: LiftKey; gap: number } | null {
  let best: { ratio: RatioResult; limiter: LiftKey; gap: number } | null = null;
  for (const r of results) {
    if (r.def.context || r.value === null || r.status === "in" || r.status === "missing") continue;
    const gap = r.status === "low" ? (r.def.lo - r.value) / r.def.lo : (r.value - r.def.hi) / r.def.hi;
    const limiter = r.status === "low" ? r.def.lowMeans : r.def.highMeans;
    if (!best || gap > best.gap) best = { ratio: r, limiter, gap };
  }
  return best;
}
