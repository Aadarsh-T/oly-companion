// "At most one small dot on a tab whose result changed; clears when opened" (UX.md returning users).
// Each tab's result is reduced to a short fingerprint; the browser keeps the fingerprint each tab had when it was last
// opened. A dot goes on the FIRST other tab whose fingerprint differs. Never on a first visit (nothing stored yet).
import { weakLinkModel } from "./weaklink.ts";
import { zonesModel, zonesVerdict } from "./zonesModel.ts";
import { sinclairModel } from "./sinclairModel.ts";
import type { HevyWorkout } from "./types.ts";

export type TabKey = "weak" | "zones" | "sinclair";
export type Prints = Partial<Record<TabKey, string>>;

export function tabPrints(ws: HevyWorkout[], now: Date): Prints {
  const w = weakLinkModel(ws, now, { weeks: 12 });
  const z = zonesModel(ws, now, 4);
  const s = sinclairModel(ws, now, { sex: "men" }).current; // the total does not depend on the table
  return {
    weak: w.verdict + "|" + w.bests.map((b) => `${b.lift}:${b.recent?.weightKg ?? "-"}`).join(","),
    zones: zonesVerdict(z) + "|" + z.lifts.map((l) => l.cells.map((c) => c.medianReps ?? "-").join("/")).join(","),
    sinclair: String(s?.totalKg ?? "-"),
  };
}

export function parsePrints(raw: string | null): Prints {
  try { const o = raw ? JSON.parse(raw) : null; return o && typeof o === "object" && !Array.isArray(o) ? o : {}; } catch { return {}; }
}

/** Returns the tab to mark (or null) and the prints to store after opening `open`. */
export function tabDot(stored: Prints, cur: Prints, open: string, order: TabKey[] = ["weak", "zones", "sinclair"]): { dot: TabKey | null; next: Prints } {
  const next: Prints = { ...stored };
  for (const k of order) if (next[k] === undefined && cur[k] !== undefined) next[k] = cur[k]; // first visit: baseline, no dot
  if ((order as string[]).includes(open)) next[open as TabKey] = cur[open as TabKey];
  const dot = order.find((k) => k !== open && stored[k] !== undefined && stored[k] !== cur[k]) ?? null;
  return { dot, next };
}
