// Bests the lifter types on Next session when the log has no snatch and no clean & jerk. Used for that screen only:
// they never reach Weak link, Training load, Sinclair, stickers or the last-visit summary. Pure functions; storage is in the UI.
import { collectSets } from "./bests.ts";
import { toKg } from "./plates.ts";
import type { LiftKey } from "./lifts.ts";
import type { SessionTemplate } from "./session.ts";
import type { HevyWorkout } from "./types.ts";

export const TYPED_LIFTS = ["snatch", "cleanJerk", "backSquat"] as const;
export type TypedLift = (typeof TYPED_LIFTS)[number];
export type TypedBests = Partial<Record<TypedLift, number>>; // kg

/** Accepted 1 rep maxes: from the empty bar to a little above the heaviest lifts on record. */
export const TYPED_RANGE: Record<"kg" | "lb", Record<TypedLift, [number, number]>> = {
  kg: { snatch: [20, 230], cleanJerk: [20, 280], backSquat: [20, 500] },
  lb: { snatch: [45, 505], cleanJerk: [45, 615], backSquat: [45, 1100] },
};

/** Typing is offered only when no made snatch and no made clean & jerk is logged anywhere in the history. */
export function canTypeBests(ws: HevyWorkout[]): boolean {
  const all = collectSets(ws);
  return !all.get("snatch")?.made.length && !all.get("cleanJerk")?.made.length;
}

/** One field: "" = left empty (null), a number in range = kg, anything else = an error to show at the field. */
export function parseTyped(raw: string, lift: TypedLift, unit: "kg" | "lb"): { kg: number | null; error?: string } {
  const s = raw.trim();
  if (!s) return { kg: null };
  const [lo, hi] = TYPED_RANGE[unit][lift];
  const v = /^\d{1,4}([.,]\d{1,2})?$/.test(s) ? Number(s.replace(",", ".")) : NaN;
  if (!(v >= lo && v <= hi)) return { kg: null, error: `Type a weight from ${lo} to ${hi} ${unit}, numbers only.` };
  return { kg: +toKg(v, unit).toFixed(4) };
}

/** Read back what the browser kept. Anything out of range or malformed is dropped. */
export function readTypedBests(raw: string | null): TypedBests {
  const out: TypedBests = {};
  try {
    const o = JSON.parse(raw ?? "{}") ?? {};
    for (const l of TYPED_LIFTS) if (typeof o[l] === "number" && o[l] >= TYPED_RANGE.kg[l][0] && o[l] <= TYPED_RANGE.kg[l][1]) out[l] = o[l];
  } catch { /* malformed: nothing typed */ }
  return out;
}

/** Clean pulls are planned off the clean. With no clean best, or a lower one, the clean & jerk stands in: whoever jerked it also cleaned it. */
export function withoutClean(t: SessionTemplate, bestsKg: Partial<Record<LiftKey, number>>): SessionTemplate {
  if (bestsKg.cleanJerk === undefined || (bestsKg.clean ?? 0) >= bestsKg.cleanJerk) return t;
  return { ...t, items: t.items.map((i) => (i.of === "clean" ? { ...i, of: "cleanJerk" as LiftKey } : i)) };
}
