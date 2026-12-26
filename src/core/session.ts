// Screen 4 model: build next session from current bests, round to real plates, preview, then (on Save only) a Hevy
// routine payload (POST /v1/routines, research/openapi.json PostRoutinesRequestBody).
import { LIFT_LABEL, liftOf, type LiftKey } from "./lifts.ts";
import { KG_PLATES, LB_PLATES, roundToPlates, toKg, fromKg, type PlateSet } from "./plates.ts";
import type { HevyWorkout } from "./types.ts";

export interface TemplateItem { lift: LiftKey; of?: LiftKey; scheme: Array<[number, number, number]>; rest: number } // [pct, reps, sets]
export interface SessionTemplate { id: string; name: string; note: string; items: TemplateItem[] }

// Plain classic sessions. Percentages are of the lift's current best (or of `of` when set, e.g. pulls off the snatch).
export const TEMPLATES: SessionTemplate[] = [
  { id: "sn-heavy", name: "Snatch heavy singles", note: "Build to one heavy single at 93%, then back off.",
    items: [
      { lift: "snatch", scheme: [[0.70, 2, 1], [0.80, 1, 1], [0.85, 1, 1], [0.90, 1, 1], [0.93, 1, 1], [0.80, 2, 2]], rest: 120 },
      { lift: "snatchPull", of: "snatch", scheme: [[1.05, 3, 3]], rest: 120 },
      { lift: "backSquat", scheme: [[0.80, 3, 4]], rest: 180 },
    ] },
  { id: "cj-volume", name: "Clean & jerk volume", note: "Doubles at moderate weight, jerks from the rack, then front squats.",
    items: [
      { lift: "cleanJerk", scheme: [[0.70, 2, 2], [0.75, 2, 3], [0.80, 1, 3]], rest: 120 },
      { lift: "jerk", of: "cleanJerk", scheme: [[0.85, 2, 3]], rest: 120 },
      { lift: "frontSquat", scheme: [[0.75, 3, 4]], rest: 180 },
      { lift: "cleanPull", of: "clean", scheme: [[1.00, 3, 3]], rest: 120 },
    ] },
  { id: "wave-3", name: "Snatch and C&J wave", note: "Two waves of singles: 80, 85, 90 then 82, 87, 92.",
    items: [
      { lift: "snatch", scheme: [[0.80, 1, 1], [0.85, 1, 1], [0.90, 1, 1], [0.82, 1, 1], [0.87, 1, 1], [0.92, 1, 1]], rest: 120 },
      { lift: "cleanJerk", scheme: [[0.80, 1, 1], [0.85, 1, 1], [0.90, 1, 1], [0.82, 1, 1], [0.87, 1, 1], [0.92, 1, 1]], rest: 150 },
    ] },
];

export interface PlannedSet { pct: number; reps: number; load: number; unit: "kg" | "lb"; kg: number; perSide: number[] }
export interface PlannedItem { lift: LiftKey; label: string; baseLift: LiftKey; baseKg: number | null; sets: PlannedSet[]; rest: number }
export interface Plan { template: SessionTemplate; items: PlannedItem[]; missing: LiftKey[] }

export function buildSession(t: SessionTemplate, bestsKg: Partial<Record<LiftKey, number>>, unit: "kg" | "lb" = "kg",
  plates: PlateSet = unit === "kg" ? KG_PLATES : LB_PLATES): Plan {
  const items: PlannedItem[] = [], missing: LiftKey[] = [];
  for (const it of t.items) {
    const base = it.of ?? it.lift, baseKg = bestsKg[base] ?? null;
    if (baseKg === null) { if (!missing.includes(base)) missing.push(base); continue; }
    const sets: PlannedSet[] = [];
    for (const [pct, reps, n] of it.scheme) {
      const r = roundToPlates(fromKg(baseKg * pct, unit), plates);
      for (let i = 0; i < n; i++) sets.push({ pct, reps, load: r.total, unit, kg: +toKg(r.total, unit).toFixed(2), perSide: r.perSide });
    }
    items.push({ lift: it.lift, label: LIFT_LABEL[it.lift], baseLift: base, baseKg, sets, rest: it.rest });
  }
  return { template: t, items, missing };
}

/** Caption when the "best" that loads are taken from was a set of several reps (Olympic lifts are never turned into an estimated max). */
export const baseNote = (reps: number): string => (reps > 1 ? ` (from a set of ${reps}, so these loads are probably light)` : "");

export interface SetGroup { first: number; count: number; set: PlannedSet }
/** Collapse consecutive identical sets (same %, reps, load) into one row, e.g. "90% 76 x 1, 2 sets". */
export function groupSets(sets: PlannedSet[]): SetGroup[] {
  const out: SetGroup[] = [];
  sets.forEach((s, i) => {
    const g = out[out.length - 1];
    if (g && g.set.pct === s.pct && g.set.reps === s.reps && g.set.load === s.load) g.count++;
    else out.push({ first: i + 1, count: 1, set: s });
  });
  return out;
}

/** Template ids come from the user's OWN logged exercises (so a "Snatch" routine uses the template they already log). */
export function templateIdsFromHistory(workouts: HevyWorkout[], custom: Record<string, LiftKey> = {}): Partial<Record<LiftKey, string>> {
  const out: Partial<Record<LiftKey, string>> = {};
  for (const w of workouts) for (const ex of w.exercises ?? []) {
    const l = liftOf(ex.title, ex.exercise_template_id, custom);
    if (l && !out[l] && ex.exercise_template_id) out[l] = ex.exercise_template_id;
  }
  return out;
}

/** Hevy's own exercise list fills in lifts the user has never logged. Custom exercises are skipped; the shortest title is the plain lift. */
export function templateIdsFromCatalog(list: Array<{ id: string; title: string; is_custom?: boolean }>): Partial<Record<LiftKey, string>> {
  const best: Partial<Record<LiftKey, { id: string; title: string }>> = {};
  for (const t of list) {
    const l = t.is_custom ? null : liftOf(t.title);
    if (l && t.id && (!best[l] || t.title.length < best[l]!.title.length)) best[l] = t;
  }
  return Object.fromEntries(Object.entries(best).map(([k, t]) => [k, t!.id]));
}

export function routinePayload(plan: Plan, ids: Partial<Record<LiftKey, string>>, title?: string) {
  const exercises = plan.items.filter((i) => ids[i.lift]).map((i) => ({
    exercise_template_id: ids[i.lift]!, superset_id: null, rest_seconds: i.rest,
    sets: i.sets.map((s) => ({ type: "normal", weight_kg: s.kg, reps: s.reps })),
  }));
  const skipped = plan.items.filter((i) => !ids[i.lift]).map((i) => i.lift);
  const pcts = "Loads from your current bests, rounded to plates.";
  return { body: { routine: { title: title ?? plan.template.name, folder_id: null, notes: pcts, exercises } }, skipped };
}

/** Hevy answers 403 {error:"routine-limit-exceeded"} when a free account already has 4 routines. */
export const UNSURE = "We could not confirm the save. Check your routines in Hevy before saving again: this one may already be there.";
export function saveErrorMessage(status: number, body: { error?: string } | null): string {
  if (status === 403 && body?.error === "routine-limit-exceeded")
    return "Hevy free accounts hold up to 4 routines, and yours are all in use. Delete one in Hevy, then save again. Nothing was changed.";
  if (status === 429) return "Hevy is busy right now. Wait a minute and save again. Nothing was changed.";
  if (status === 401) return "Your Hevy sign in has expired. Connect again, then save. Nothing was changed.";
  if (status >= 500) return UNSURE; // Hevy may have stored the routine before the answer was lost
  return `Hevy did not accept the routine (error ${status}). Nothing was changed.`;
}
