// Screen 3 model: total (best snatch + best C&J) and Sinclair per 4 week block, newest last.
// Bodyweight per block: the latest Hevy body measurement on or before the block end (only when the user asked us to read
// them), else the one bodyweight the user typed in (applied to every block, and the UI says so).
import { collectSets, bestOf, WEEK_MS } from "./bests.ts";
import { sinclairTotal, SINCLAIR, type SinclairTable } from "./sinclair.ts";
import type { HevyWorkout, SetRef } from "./types.ts";

export interface BodyWeight { date: string; kg: number } // from /v1/body_measurements (date = YYYY-MM-DD)
export interface SinclairBlock { start: Date; end: Date; snatch: SetRef | null; cj: SetRef | null; totalKg: number | null;
  bwKg: number | null; bwSource: "hevy" | "manual" | null; bwDate: string | null; sinclair: number | null }
export interface SinclairModel { table: SinclairTable; blocks: SinclairBlock[]; current: SinclairBlock | null; note: string }

export function bodyweightAt(list: BodyWeight[], at: Date): number | null {
  return weighInAt(list, at)?.kg ?? null;
}

/** The latest weigh in on or before `at` (so the page can say "from Hevy, Dec 18"). */
export function weighInAt(list: BodyWeight[], at: Date): BodyWeight | null {
  let best: BodyWeight | null = null;
  for (const b of list) {
    const t = Date.parse(b.date + "T23:59:59Z");
    if (!(b.kg > 0) || t > at.getTime()) continue;
    if (!best || t > Date.parse(best.date + "T23:59:59Z")) best = b;
  }
  return best;
}

export function sinclairModel(ws: HevyWorkout[], now: Date, opts: { sex: "men" | "women"; manualKg?: number | null;
  measurements?: BodyWeight[]; maxBlocks?: number; custom?: Record<string, never> }): SinclairModel {
  const table = SINCLAIR[opts.sex];
  const all = collectSets(ws);
  const sn = all.get("snatch")?.made ?? [], cj = all.get("cleanJerk")?.made ?? [];
  const first = Math.min(...[...sn, ...cj].map((s) => Date.parse(s.date)));
  const blocks: SinclairBlock[] = [];
  const max = opts.maxBlocks ?? 13;
  for (let i = 0; i < max; i++) {
    const end = new Date(now.getTime() - i * 4 * WEEK_MS), start = new Date(end.getTime() - 4 * WEEK_MS);
    if (!isFinite(first) || end.getTime() < first) break;
    const s = bestOf(sn, start, end), c = bestOf(cj, start, end);
    const totalKg = s && c ? s.weightKg + c.weightKg : null;
    const wi = opts.measurements?.length ? weighInAt(opts.measurements, end) : null;
    const hevyBw = wi ? wi.kg : null;
    const bwKg = hevyBw ?? (opts.manualKg && opts.manualKg > 0 ? opts.manualKg : null);
    const bwSource = hevyBw ? "hevy" : bwKg ? "manual" : null;
    blocks.unshift({ start, end, snatch: s, cj: c, totalKg, bwKg, bwSource, bwDate: hevyBw ? wi!.date : null,
      sinclair: totalKg !== null && bwKg !== null ? sinclairTotal(totalKg, bwKg, table) : null });
  }
  const current = blocks.length ? blocks[blocks.length - 1] : null;
  const note = !sn.length || !cj.length ? "A total needs both a snatch and a clean & jerk in your Hevy log." : "";
  return { table, blocks, current, note };
}
