// Round a target load to what can actually be loaded on a bar.
export interface PlateSet { unit: "kg" | "lb"; bar: number; plates: number[] } // plates: per side, available sizes

export const KG_PLATES: PlateSet = { unit: "kg", bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 2, 1.5, 1, 0.5] };
export const KG_PLATES_15: PlateSet = { ...KG_PLATES, bar: 15 };
export const LB_PLATES: PlateSet = { unit: "lb", bar: 45, plates: [45, 35, 25, 10, 5, 2.5] };

/** Smallest load step = 2 x smallest plate. Returns the nearest loadable total (ties round down) and plates per side. */
export function roundToPlates(target: number, ps: PlateSet): { total: number; perSide: number[] } {
  const step = 2 * Math.min(...ps.plates);
  const k = Math.max(0, (target - ps.bar) / step);
  const lo = Math.floor(k + 1e-9), frac = k - lo;
  const n = frac > 0.5 + 1e-9 ? lo + 1 : lo;
  const total = +(ps.bar + n * step).toFixed(2);
  return { total, perSide: platesFor(total, ps) };
}

/** Greedy plate breakdown per side (fine for standard sets: every size is reachable from the smaller ones). */
export function platesFor(total: number, ps: PlateSet): number[] {
  let side = +((total - ps.bar) / 2).toFixed(3);
  const out: number[] = [];
  for (const p of [...ps.plates].sort((a, b) => b - a)) {
    while (side >= p - 1e-9) { out.push(p); side = +(side - p).toFixed(3); }
  }
  return out;
}

export const KG_PER_LB = 0.45359237;
export const toKg = (v: number, unit: "kg" | "lb") => (unit === "kg" ? v : v * KG_PER_LB);
export const fromKg = (kg: number, unit: "kg" | "lb") => (unit === "kg" ? kg : kg / KG_PER_LB);
