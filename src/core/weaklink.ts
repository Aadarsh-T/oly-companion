// Screen 1 model: everything the weak link screen shows, as plain data. UI copy rules: sentence case, no hyphens,
// no exclamation marks, short and specific. Every number carries the SetRef it came from.
import { collectSets, currentBests, makeRate, maxBests, WEEK_MS, type LiftSets } from "./bests.ts";
import { LIFT_LABEL, type LiftKey } from "./lifts.ts";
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
  const squatOk = ratios.filter((r) => ["cj_bs", "cj_fs", "cl_bs"].includes(r.def.id) && r.status === "in").length > 0;
  const squatChecked = ratios.some((r) => ["cj_bs", "cj_fs", "cl_bs"].includes(r.def.id) && r.status !== "missing");
  switch (limiter) {
    case "snatch":
      return (squatOk ? "Strength is there. " : "") + "Your snatch is behind your clean & jerk, so snatch technique is the likely limiter.";
    case "cleanJerk":
      return "Your clean & jerk is behind your snatch. Look at the jerk and the clean recovery before adding strength work.";
    case "clean":
      return "Your back squat supports a heavier clean. The clean itself is the likely limiter, not leg strength.";
    case "backSquat":
    case "frontSquat":
      return `Your ${limiter === "backSquat" ? "back" : "front"} squat is the limiter. Your clean & jerk is close to what that squat usually supports.`;
    case null:
      return squatChecked || ratios.some((r) => r.status !== "missing")
        ? "Nothing stands out. Every lift you have logged sits inside the coaching ranges."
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
  const ratios = evalRatios(new Map([...maxBests(all, now, weeks)].map(([k, v]) => [k, v.recent])));
  const wl = weakLink(ratios);
  const since = new Date(now.getTime() - weeks * WEEK_MS);
  const bests: BestRow[] = ORDER.filter((k) => b.has(k)).map((k) => {
    const v = b.get(k)!;
    const mr = OLY_MAKE.includes(k) && v.recent ? makeRate(all.get(k) as LiftSets, v.recent.weightKg, since) : null;
    return { lift: k, label: LIFT_LABEL[k], recent: v.recent, allTime: v.allTime,
      makeRate: mr && mr.attempts >= 5 ? { made: mr.made, missed: mr.missed, rate: mr.rate } : null };
  });
  const usable = ratios.some((r) => r.status !== "missing");
  let verdict: string;
  if (!usable) {
    const hasSn = !!recent.get("snatch"), hasCj = !!recent.get("cleanJerk");
    verdict = !hasSn && !hasCj
      ? `Not enough data yet. There is no snatch or clean & jerk in your last ${weeks} weeks of Hevy workouts.`
      : `Not enough data yet. Log a ${hasSn ? "clean & jerk" : "snatch"} or a squat to compare against.`;
  } else {
    verdict = verdictFor(ratios, wl?.limiter ?? null);
    // Coaching ranges are loose guidelines: a ratio just outside one is a lean, not a diagnosis.
    if (wl && wl.gap < CLOSE_GAP) {
      const pts = Math.abs(wl.ratio.value! - (wl.ratio.status === "low" ? wl.ratio.def.lo : wl.ratio.def.hi)) * 100;
      verdict = `Close call: ${wl.ratio.def.label.toLowerCase()} is only ${pts.toFixed(1)} points ${wl.ratio.status === "low" ? "under" : "over"} a loose coaching range. `
        + verdict.replace(/^Strength is there\. /, "").replace("is the likely limiter", "may be the limiter")
          .replace("is the limiter", "may be the limiter");
    }
  }
  const cl = recent.get("clean"), cj = recent.get("cleanJerk");
  const cleanOverCj = cl && cj && cl.reps === 1 && cl.weightKg - cj.weightKg >= 1 ? { cleanKg: cl.weightKg, cjKg: cj.weightKg } : null;
  return { windowWeeks: weeks, verdict, cleanOverCj, limiter: wl?.limiter ?? null, thin: !usable, ratios, bests };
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
      lines.push(`${r.def.label} ${pc(r.value!)}${r.estimated ? " est." : ""} (range ${range}, ${r.def.lo === 0 && r.status === "in" ? "squat not limiting" : word[r.status]})`);
    }
  }
  if (rs.some((r) => r.estimated)) lines.push("est. = squat 1 rep max estimated from a set of 2 to 5 reps (Epley).");
  lines.push("", "From my Hevy log via Oly Companion. Ranges are published coaching guidelines, not targets.");
  return lines.join("\n");
}
