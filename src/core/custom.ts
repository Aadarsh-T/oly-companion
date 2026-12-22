// Custom exercise mapping. A lifter who logs "Squat Snatch (custom)" or "Comp C&J" can map it to a lift once.
// The map (exercise template id -> lift) lives only in a first party cookie (oc_map) in their browser.
import { LIFT_LABEL, liftOf, type LiftKey } from "./lifts.ts";
import type { HevyWorkout } from "./types.ts";

export const MAX_MAPPED = 24; // keeps the cookie well under 4 KB

/** Parse the cookie value; anything malformed or unknown is dropped, never thrown. */
export function parseMap(raw: string | null | undefined): Record<string, LiftKey> {
  const out: Record<string, LiftKey> = {};
  if (!raw) return out;
  let obj: unknown;
  try { obj = JSON.parse(raw); } catch { return out; }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return out;
  for (const [id, v] of Object.entries(obj as Record<string, unknown>)) {
    if (Object.keys(out).length >= MAX_MAPPED) break;
    if (/^[\w-]{1,64}$/.test(id) && typeof v === "string" && v in LIFT_LABEL) out[id] = v as LiftKey;
  }
  return out;
}

export function setMapping(map: Record<string, LiftKey>, id: string, lift: LiftKey | ""): Record<string, LiftKey> {
  const next = { ...map };
  if (lift) next[id] = lift; else delete next[id];
  return parseMap(JSON.stringify(next));
}

export interface Unmatched { id: string; title: string; sets: number; mapped: LiftKey | null }

/** Exercises with loaded working sets that the title rules do not recognise, plus ones already mapped (so they can be undone). */
export function mappableExercises(ws: HevyWorkout[], map: Record<string, LiftKey>, limit = 8): Unmatched[] {
  const by = new Map<string, Unmatched>();
  for (const w of ws) for (const ex of w.exercises ?? []) {
    const id = ex.exercise_template_id;
    if (!id || liftOf(ex.title) !== null) continue;
    const sets = (ex.sets ?? []).filter((s) => s.type !== "warmup" && (s.weight_kg ?? 0) > 0 && (s.reps ?? 0) >= 1).length;
    if (!sets && !map[id]) continue;
    const u = by.get(id) ?? { id, title: ex.title, sets: 0, mapped: map[id] ?? null };
    u.sets += sets; by.set(id, u);
  }
  const all = [...by.values()].sort((a, b) => Number(!!b.mapped) - Number(!!a.mapped) || b.sets - a.sets || a.title.localeCompare(b.title));
  return all.filter((u) => u.mapped).concat(all.filter((u) => !u.mapped).slice(0, limit));
}

/** Rename mapped exercises to the lift's own name so every model downstream sees them without extra plumbing. */
export function applyMap(ws: HevyWorkout[], map: Record<string, LiftKey>): HevyWorkout[] {
  if (!Object.keys(map).length) return ws;
  return ws.map((w) => ({ ...w, exercises: (w.exercises ?? []).map((ex) =>
    map[ex.exercise_template_id] && liftOf(ex.title) === null ? { ...ex, title: LIFT_LABEL[map[ex.exercise_template_id]] } : ex) }));
}
