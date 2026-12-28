// Screen 1 model: everything the weak link screen shows, as plain data. UI copy rules: sentence case, no hyphens,
// no exclamation marks, short and specific. Every number carries the SetRef it came from.
import { bestE1rm, collectSets, currentBests, makeRate, maxBests, WEEK_MS, type LiftSets } from "./bests.ts";
import { LIFT_LABEL, OLY_LIFTS, type LiftKey } from "./lifts.ts";
import { evalRatios, weakLink, type RatioResult } from "./ratios.ts";
import type { HevyWorkout, SetRef } from "./types.ts";

export interface BestRow { lift: LiftKey; label: string; recent: SetRef | null; allTime: SetRef | null;
  makeRate: { made: number; missed: number; rate: number | null } | null }
export interface WeakLinkModel {
  windowWeeks: number;
  verdict: string;           // one plain sentence (two at most)
  /** Plain data, no coaching range: best clean in the window is heavier than best clean & jerk -> the jerk caps the C&J. */
  cleanOverCj: { cleanKg: number; cjKg: number } | null;
  limiter: LiftKey | null;
  thin: boolean;             // not enough data for a verdict
  ratios: RatioResult[];
  bests: BestRow[];
}

const ORDER: LiftKey[] = ["snatch", "cleanJerk", "clean", "jerk", "frontSquat", "backSquat", "powerSnatch", "powerClean",
  "hangSnatch", "hangClean", "overheadSquat", "snatchPull", "cleanPull"];
const OLY_MAKE: LiftKey[] = ["snatch", "cleanJerk", "clean", "jerk"];

/** Relative gap below which a ratio outside its range is called a close call (2% = 1.6 points on a 78-83% range). */
export const CLOSE_GAP = 0.02;

export function verdictFor(ratios: RatioResult[], limiter: LiftKey | null): string {
  const squatOk = ratios.filter((r) => r.def.id === "cl_bs" && r.status === "in").length > 0;
  switch (limiter) {
    case "snatch":
      return (squatOk ? "Strength is there. " : "") + "Your snatch is behind your clean & jerk. Technique is one likely reason. Mobility, speed and body proportions are others coach Greg Everett lists.";
    case "cleanJerk":
      return "Your clean & jerk is behind your snatch. Limited squat strength is one likely reason. Long limbs, a light build or being more explosive than strong are others coach Greg Everett lists.";
    case "clean":
      return "Your back squat supports a heavier clean, so leg strength is probably not what holds the clean back.";
    case "backSquat":
    case "frontSquat":
      return `Your ${limiter === "backSquat" ? "back" : "front"} squat may be the limiter. Your clean is already high for that squat.`;
    case null:
      return ratios.some((r) => !r.def.context && r.status !== "missing")
        ? "Nothing stands out. Every ratio your log can check sits inside its coaching range."
        : "";
    default:
      return `Your ${LIFT_LABEL[limiter].toLowerCase()} is the likely limiter.`;
  }
}

export function weakLinkModel(workouts: HevyWorkout[], now: Date, opts: { weeks?: number; custom?: Record<string, LiftKey> } = {}): WeakLinkModel {
  const weeks = opts.weeks ?? 12;
  const all = collectSets(workouts, opts.custom);
  const b = currentBests(all, now, weeks);
  const recent = new Map<LiftKey, SetRef | null>([...b].map(([k, v]) => [k, v.recent]));
  // Ratio sources compare 1 rep maxes: squats logged as triples get an Epley estimate (flagged on the ratio).
  // An Olympic lift whose heaviest set has 2+ reps has no fair single to compare, so its ratios stay unjudged.
  const ratios = evalRatios(new Map([...maxBests(all, now, weeks)].map(([k, v]) => [k, OLY_LIFTS.has(k) && v.recent && v.recent.reps > 1 ? null : v.recent])));
  const wl = weakLink(ratios);
  const since = new Date(now.getTime() - weeks * WEEK_MS);
  const bests: BestRow[] = ORDER.filter((k) => b.has(k)).map((k) => {
    const v = b.get(k)!;
    const mr = OLY_MAKE.includes(k) && v.recent ? makeRate(all.get(k) as LiftSets, v.recent.weightKg, since) : null;
    return { lift: k, label: LIFT_LABEL[k], recent: v.recent, allTime: v.allTime,
      makeRate: mr && mr.attempts >= 5 ? { made: mr.made, missed: mr.missed, rate: mr.rate } : null };
  });
  // The front / back squat ratio is context only: it says nothing about the Olympic lifts, so it cannot carry a verdict.
  const usable = ratios.some((r) => !r.def.context && r.status !== "missing");
  let verdict: string;
  if (!usable) {
    const hasSn = !!recent.get("snatch"), hasCj = !!recent.get("cleanJerk");
    const multi = (["snatch", "cleanJerk"] as LiftKey[]).filter((k) => (recent.get(k)?.reps ?? 0) > 1).map((k) => LIFT_LABEL[k].toLowerCase());
    verdict = multi.length
      ? `Not enough data yet. Your heaviest ${multi.join(" and ")} ${multi.length > 1 ? "sets are sets" : "is a set"} of 2 or more. Log a heavier single to compare.`
      : !hasSn && !hasCj
      ? `Not enough data yet. There is no snatch or clean & jerk in your last ${weeks} weeks of Hevy workouts.`
      : `Not enough data yet. Log a ${hasSn ? "clean & jerk" : "snatch"}, or a clean and a back squat (sets of 1 to 5), to compare.`;
  } else {
    verdict = verdictFor(ratios, wl?.limiter ?? null);
    // Coaching ranges are loose guidelines: a ratio just outside one is a lean, not a diagnosis.
    if (wl && wl.gap < CLOSE_GAP) {
      const pts = Math.abs(wl.ratio.value! - (wl.ratio.status === "low" ? wl.ratio.def.lo : wl.ratio.def.hi)) * 100;
      verdict = `Close call: ${wl.ratio.def.label.toLowerCase()} is only ${pts.toFixed(1)} points ${wl.ratio.status === "low" ? "under" : "over"} a loose coaching range. `
        + verdict.replace(/^Strength is there\. /, "").replace("is one likely reason", "may be one reason");
    }
  }
  const cl = recent.get("clean"), cj = recent.get("cleanJerk");
  const cleanOverCj = cl && cj && cl.reps === 1 && cl.weightKg - cj.weightKg >= 1 ? { cleanKg: cl.weightKg, cjKg: cj.weightKg } : null;
  return { windowWeeks: weeks, verdict, cleanOverCj, limiter: wl?.limiter ?? null, thin: !usable, ratios, bests };
}

/** True when no snatch, clean or jerk of any kind is logged anywhere in the history. */
export function noOly(workouts: HevyWorkout[]): boolean {
  return ![...collectSets(workouts)].some(([k, v]) => OLY_LIFTS.has(k) && (v.made.length || v.missed.length));
}

/** Everett's "back squat about 125-135% of the clean", turned round: the clean a squat would go with. Best squat of 1 to 5 reps in the last year. */
export function cleanFromSquat(workouts: HevyWorkout[], now: Date): { squatKg: number; loKg: number; hiKg: number; estimated: boolean } | null {
  const sq = collectSets(workouts).get("backSquat");
  const s = sq ? bestE1rm(sq.made, new Date(now.getTime() - 52 * WEEK_MS), now) : null;
  return s && { squatKg: s.weightKg, loKg: s.weightKg / 1.35, hiKg: s.weightKg / 1.25, estimated: !!s.estFrom };
}

export function cleanOverCjText(c: { cleanKg: number; cjKg: number }, w: (kg: number) => string, unit: string): string {
  return `Your best clean (${w(c.cleanKg)} ${unit}) is heavier than your best clean & jerk (${w(c.cjKg)} ${unit}): you have cleaned weights you did not jerk, so the jerk looks like what caps your clean & jerk.`;
}

/** One short secondary line for the board (the long form stays in the coach text). */
export function cleanOverCjShort(c: { cleanKg: number; cjKg: number }, w: (kg: number) => string, unit: string): string {
  return `Also: you clean ${w(c.cleanKg - c.cjKg)} ${unit} more than you clean & jerk, so your jerk is close behind.`;
}

/** Plain text a lifter can paste to their coach: verdict, bests with dates, ratios with ranges. No links, no branding beyond one line. */
export function summaryText(m: WeakLinkModel, f: { w: (kg: number) => string; unit: string; day: (iso: string) => string }): string {
  const pc = (v: number) => `${(v * 100).toFixed(1)}%`;
  const word = { low: "below", in: "in range", high: "above", missing: "" } as const;
  const lines = [`Weak link, last ${m.windowWeeks === 52 ? "year" : `${m.windowWeeks} weeks`} (${f.unit})`];
  if (m.verdict) lines.push(m.verdict);
  if (m.cleanOverCj) lines.push(cleanOverCjText(m.cleanOverCj, f.w, f.unit));
  const bests = m.bests.filter((b) => b.recent);
  if (bests.length) {
    lines.push("", "Bests:");
    for (const b of bests) {
      const r = b.recent!;
      const mr = b.makeRate ? `, made ${b.makeRate.made} of ${b.makeRate.made + b.makeRate.missed}` : "";
      lines.push(`${b.label} ${f.w(r.weightKg)}${r.reps > 1 ? ` x ${r.reps}` : ""} (${f.day(r.date)}${mr})`);
    }
  }
  const rs = m.ratios.filter((r) => r.value !== null);
  if (rs.length) {
    lines.push("", "Ratios:");
    for (const r of rs) {
      const range = r.def.lo ? `${pc(r.def.lo)}-${pc(r.def.hi)}` : `up to ${pc(r.def.hi)}`;
      lines.push(`${r.def.label} ${pc(r.value!)}${r.estimated ? " est." : ""} (range ${range}, ${r.def.lo === 0 ? `squat ${r.status === "in" ? "at or above" : "below"} the elite average` : word[r.status]})`);
    }
  }
  if (rs.some((r) => r.estimated)) lines.push("est. = squat 1 rep max estimated from a set of 2 to 5 reps (Epley).");
  lines.push("", "From my Hevy log via Oly Companion. Ranges are published coaching guidelines, not targets.");
  return lines.join("\n");
}

/** The board headline: two or three words that name the weak link. */
export function headlineFor(m: WeakLinkModel): string {
  if (m.thin) return m.bests.some((b) => (b.lift === "snatch" || b.lift === "cleanJerk") && b.recent) ? "Not enough lifts yet" : "Empty bar";
  switch (m.limiter) {
    case "snatch": return "Your snatch";
    case "cleanJerk": return "Your clean & jerk";
    case "clean": return "Your clean";
    case "jerk": return "Your jerk";
    case "backSquat": case "frontSquat": return "Squat strength";
    default: return "Nothing lagging";
  }
}
