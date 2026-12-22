// Sinclair coefficient: coef = 10^(A * log10(bw / b)^2) for bw < b, else 1. Sinclair total = total * coef.
// TABLE STATUS (2026-12-22): CURRENT = 2025-2028 cycle. A/b fitted to the full Alberta Weightlifting Association tables
// "Male/Female Sinclair Coefficients (2025-2028)" (AWA, IWF affiliated; copies via pzpc.pl, saved in research/
// sinclair_2025_2028_*_AWA.pdf): men reproduce all 1,693 rows (32.0-201.2 kg), women all 1,361 rows (28.0-164.0 kg),
// max error 6e-7 = the tables' 6-decimal rounding (see tests). Men's A/b match the values quoted by calculator sites.
// 2021-2024 values reproduce all 14 coefficients printed on the Quebec federation charts (fedhaltero.qc.ca).
// 2017-2020 values are from the IWF 2017 PDF as quoted on Wikipedia (worked example 61.9 kg -> 1.4257315812).
// The user picks the men's or women's table; the UI must print the cycle next to every Sinclair number.
export interface SinclairTable { cycle: string; A: number; b: number }
export const SINCLAIR: Record<"men" | "women", SinclairTable> = {
  men: { cycle: "2025-2028", A: 0.700767819, b: 201.159 },
  women: { cycle: "2025-2028", A: 0.674107987, b: 163.918 },
};
export const SINCLAIR_2021: Record<"men" | "women", SinclairTable> = {
  men: { cycle: "2021-2024", A: 0.722762521, b: 193.609 },
  women: { cycle: "2021-2024", A: 0.787004341, b: 153.757 },
};
export const SINCLAIR_2017: Record<"men" | "women", SinclairTable> = {
  men: { cycle: "2017-2020", A: 0.751945030, b: 175.508 },
  women: { cycle: "2017-2020", A: 0.783497476, b: 153.655 },
};

export function sinclairCoef(bodyweightKg: number, t: SinclairTable): number {
  if (!(bodyweightKg > 0)) return NaN;
  if (bodyweightKg >= t.b) return 1;
  const x = Math.log10(bodyweightKg / t.b);
  return Math.pow(10, t.A * x * x);
}

export const sinclairTotal = (totalKg: number, bodyweightKg: number, t: SinclairTable) =>
  totalKg * sinclairCoef(bodyweightKg, t);
