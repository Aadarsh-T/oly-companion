import { liftOf, OLY_LIFTS, type LiftKey } from "./lifts.ts";
import type { HevyWorkout, SetRef } from "./types.ts";

export interface LiftSets {
  made: SetRef[];   // completed working sets (normal, dropset; failure sets for non Olympic lifts)
  missed: SetRef[]; // Olympic lifts: 1 rep "failure" sets or 0 rep sets = missed attempts
}

/** Group every non warmup set with a load and reps by lift. */
export function collectSets(workouts: HevyWorkout[], custom: Record<string, LiftKey> = {}): Map<LiftKey, LiftSets> {
  const out = new Map<LiftKey, LiftSets>();
  for (const w of workouts) {
    for (const ex of w.exercises ?? []) {
      const lift = liftOf(ex.title, ex.exercise_template_id, custom);
      if (!lift) continue;
      for (const s of ex.sets ?? []) {
        if (s.type === "warmup") continue;
        const kg = s.weight_kg ?? 0, reps = s.reps ?? 0;
        if (!(kg > 0)) continue;
        const ref: SetRef = { workoutId: w.id, workoutTitle: w.title, date: w.start_time, exerciseIndex: ex.index,
          setIndex: s.index, weightKg: kg, reps };
        const bucket = out.get(lift) ?? { made: [], missed: [] };
        out.set(lift, bucket);
        // A miss on an Olympic lift: a failure set of 0-1 reps, or any loaded set logged with 0 reps.
        if (OLY_LIFTS.has(lift) && ((s.type === "failure" && reps <= 1) || reps === 0)) bucket.missed.push(ref);
        else if (reps >= 1) bucket.made.push(ref);
      }
    }
  }
  return out;
}

export interface Best { lift: LiftKey; weightKg: number; set: SetRef }

/** Heaviest made set (reps >= 1) on or after `since`, whatever its reps: 75 x 2 proves at least 75, so it outranks a single at 60.
 *  Equal weights: a single wins, then the earliest set (when it was first made). */
export function bestOf(sets: SetRef[], since?: Date, until?: Date): SetRef | null {
  let best: SetRef | null = null;
  for (const s of sets) {
    const t = Date.parse(s.date);
    if (since && t < since.getTime()) continue;
    if (until && t > until.getTime()) continue;
    if (!best || s.weightKg > best.weightKg) { best = s; continue; }
    if (s.weightKg < best.weightKg) continue;
    const one = s.reps === 1, bestOne = best.reps === 1;
    if (one !== bestOne ? one : t < Date.parse(best.date)) best = s;
  }
  return best;
}

export const WEEK_MS = 7 * 24 * 3600 * 1000;

export function currentBests(all: Map<LiftKey, LiftSets>, now: Date, weeks = 12) {
  const since = new Date(now.getTime() - weeks * WEEK_MS);
  const res = new Map<LiftKey, { recent: SetRef | null; allTime: SetRef | null }>();
  for (const [lift, b] of all) {
    res.set(lift, { recent: bestOf(b.made, since, now), allTime: bestOf(b.made, undefined, now) });
  }
  return res;
}

/** Make rate for an Olympic lift: made singles at >= `minPct` of best over (made singles + misses) in the window. */
export function makeRate(b: LiftSets, bestKg: number, since: Date, minPct = 0.85) {
  const inWin = (s: SetRef) => Date.parse(s.date) >= since.getTime() && s.weightKg >= minPct * bestKg;
  const made = b.made.filter((s) => inWin(s) && s.reps === 1).length;
  const missed = b.missed.filter(inWin).length;
  return { made, missed, attempts: made + missed, rate: made + missed ? made / (made + missed) : null };
}

/** Squats are compared as 1 rep maxes: a single as lifted, sets of 2 to 5 via Epley w(1 + r/30) (estimate, labelled). */
export const ESTIMATED_LIFTS: ReadonlySet<LiftKey> = new Set<LiftKey>(["frontSquat", "backSquat"]);
export function e1rmKg(s: SetRef): number | null {
  if (s.reps <= 1) return s.weightKg;
  return s.reps <= 5 ? s.weightKg * (1 + s.reps / 30) : null;
}
/** Best estimated 1RM in the window as a SetRef (weightKg = estimate, estFrom = the real set). Singles win ties. */
export function bestE1rm(sets: SetRef[], since?: Date, until?: Date): SetRef | null {
  let best: SetRef | null = null, bestKg = 0;
  for (const s of sets) {
    const t = Date.parse(s.date);
    if (since && t < since.getTime()) continue;
    if (until && t > until.getTime()) continue;
    const e = e1rmKg(s);
    if (e === null) continue;
    if (e > bestKg + 1e-9 || (Math.abs(e - bestKg) <= 1e-9 && best?.estFrom && s.reps <= 1)) {
      bestKg = e; best = s.reps <= 1 ? s : { ...s, weightKg: e, reps: 1, estFrom: { weightKg: s.weightKg, reps: s.reps } };
    }
  }
  return best;
}

/** Like currentBests, but squats are (estimated) 1 rep maxes: the base for every "% of best" and every ratio. */
export function maxBests(all: Map<LiftKey, LiftSets>, now: Date, weeks = 12) {
  const res = currentBests(all, now, weeks);
  const since = new Date(now.getTime() - weeks * WEEK_MS);
  for (const k of ESTIMATED_LIFTS) {
    const b = all.get(k);
    if (b) res.set(k, { recent: bestE1rm(b.made, since, now), allTime: bestE1rm(b.made, undefined, now) });
  }
  return res;
}
