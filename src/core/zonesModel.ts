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

/** Prilepin's figures come from the snatch and C&J only (Everett), so only these lifts are judged. */
export const JUDGED: LiftKey[] = ["snatch", "cleanJerk", "clean"];
const ZLABEL: Record<string, string> = { "<70": "below 70%", "70-80": "70 to 79%", "80-90": "80 to 89%", "90+": "90% and up" };
export const zoneLabel = (k: string) => ZLABEL[k] ?? k;

/** One plain sentence for the zones screen. */
export function zonesVerdict(m: ZonesModel): string {
  const judged = m.lifts.filter((l) => JUDGED.includes(l.lift));
  if (!judged.length) return m.note || `No snatch, clean & jerk or clean in the last ${m.weeks} weeks, so there is nothing to compare.`;
  const over: string[] = [], heavyUnder: string[] = [];
  for (const l of judged) {
    const z90 = l.cells.find((c) => c.zone === "90+")!, z80 = l.cells.find((c) => c.zone === "80-90")!;
    if (z90.status === "over" || z80.status === "over") over.push(l.label.toLowerCase());
    if ((z90.status === "none" || z90.status === "under") && (z80.status === "none" || z80.status === "under")) heavyUnder.push(l.label.toLowerCase());
  }
  const list = (xs: string[]) => xs.length < 2 ? xs.join("") : xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1];
  if (over.length) return `Heavy: your ${list(over)} sessions had more reps at 80% and up than Prilepin's lifters did per session.`;
  if (heavyUnder.length === judged.length) return `Light: few reps at 80% and up in the last ${m.weeks} weeks. Fine for a base block, thin before a meet.`;
  if (heavyUnder.length) return `Mixed: your ${list(heavyUnder)} had little work at 80% and up; the rest sits inside Prilepin's ranges.`;
  return `Your heavy sessions sit inside Prilepin's ranges for every Olympic lift you logged.`;
}

/** One plain line of what to do, under the verdict (UX.md). Ranges are Prilepin's, quoted from the model cells. Empty when
 *  there is nothing judged. Same branch order as zonesVerdict so the two lines never disagree. */
export function zonesAction(m: ZonesModel): string {
  const judged = m.lifts.filter((l) => JUDGED.includes(l.lift));
  if (!judged.length) return "";
  const r = (l: ZoneLift, z: string) => l.cells.find((c) => c.zone === z)!.range;
  const [a90, b90] = r(judged[0], "90+"), [a80, b80] = r(judged[0], "80-90");
  const over: string[] = [], heavyUnder: string[] = [];
  for (const l of judged) {
    const z90 = l.cells.find((c) => c.zone === "90+")!, z80 = l.cells.find((c) => c.zone === "80-90")!;
    if (z90.status === "over" || z80.status === "over") over.push(l.label.toLowerCase());
    if ((z90.status === "none" || z90.status === "under") && (z80.status === "none" || z80.status === "under")) heavyUnder.push(l.label.toLowerCase());
  }
  const list = (xs: string[]) => xs.length < 2 ? xs.join("") : xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1];
  if (over.length) return `To ease off: keep a session to about ${b80} reps at 80 to 89% or ${b90} at 90% and up.`;
  if (heavyUnder.length === judged.length) return `For a heavy block: add 1 to 2 sessions a week with singles or doubles at 90% and up (Prilepin: ${a90} to ${b90} reps a session).`;
  if (heavyUnder.length) return `For the ${list(heavyUnder)}: add one session a week at 80% and up (Prilepin: ${a80} to ${b80} reps a session at 80 to 89%).`;
  return "Keep it as it is; nothing here asks for a change.";
}

/** One short line per judged lift for the collapsed Training load view (UX.md: about 8 numbers visible by default).
 *  Names only the zones outside Prilepin's range, with the median reps there; "within" otherwise. */
export function zonesLiftLine(l: ZoneLift): { text: string; heavyOver: boolean; shared?: string; most?: string } {
  const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
  const reps = (n: number) => `${fmt(n)} rep${n === 1 ? "" : "s"}`;
  const reached = l.cells.filter((c) => c.status !== "none");
  if (!reached.length) return { text: "No working sets at 50% and up in this period.", heavyOver: false };
  const heavyOver = l.cells.some((c) => c.status === "over" && (c.zone === "90+" || c.zone === "80-90"));
  // Heaviest zone first (the one the verdict talks about); zones grouped by status so the line stays short. Rep counts only
  // where the lifter did MORE than Prilepin, the one case that asks for a change in load.
  const list = (xs: string[]) => xs.length < 2 ? xs.join("") : xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1];
  const cells = [...l.cells].reverse();
  const over = cells.filter((c) => c.status === "over").map((c) => `${zoneLabel(c.zone)} (${reps(c.medianReps!)} a session)`);
  const underCells = cells.filter((c) => c.status === "under");
  // Under in every zone from some point to the top (e.g. 70 to 79%, 80 to 89% and 90% and up) reads as "at 70% and up".
  const top = underCells.length > 1 && underCells.every((c, i) => c.zone === cells[i].zone);
  const FROM: Record<string, string> = { "<70": "50%", "70-80": "70%", "80-90": "80%", "90+": "90%" };
  const under = top ? `${FROM[underCells[underCells.length - 1].zone]} and up` : list(underCells.map((c) => zoneLabel(c.zone)));
  // QA 22: name the zone that is furthest short (relative to Prilepin's floor) so each lift's line carries its own numbers.
  const worst = underCells.reduce<ZoneCell | null>((w, c) => (c.medianReps === null ? w : !w || (c.range[0] - c.medianReps) / c.range[0] > (w.range[0] - (w.medianReps as number)) / w.range[0] ? c : w), null);
  // QA 28: "most below 70%", not "most at below 70%".
  const mostZ = worst ? `${worst.zone === "<70" ? "" : "at "}${zoneLabel(worst.zone)} (${reps(worst.medianReps as number)} vs ${worst.range[0]} to ${worst.range[1]})` : "";
  const most = worst && underCells.length > 1 ? `, most ${mostZ}` : "";
  const off = [over.length ? `more reps than Prilepin at ${list(over)}` : "", underCells.length ? `fewer reps than Prilepin at ${under}${most}` : ""].filter(Boolean);
  const heavyNone = l.cells.filter((c) => (c.zone === "90+" || c.zone === "80-90") && c.status === "none").length === 2;
  if (!off.length) return { text: heavyNone ? "Within Prilepin where you trained; nothing at 80% and up." : "Within Prilepin in every zone you reached.", heavyOver };
  const s = off.join("; ");
  // Polish 2: when every lift shares the same "fewer reps" clause, the screen says it once and keeps only "most short at ..." per lift.
  const parts = !over.length && underCells.length ? { shared: `Fewer reps than Prilepin at ${under}`, most: most ? `Most short ${mostZ}.` : "" } : {};
  return { text: s[0].toUpperCase() + s.slice(1) + ".", heavyOver, ...parts };
}
