// "Sample lifter": a synthetic, clearly labelled 16 week training block in the Hevy API workout shape.
// Deterministic (seeded) so screenshots and tests are stable. Numbers are deliberately not round.
// Story the screens should tell: strength is there (squats in range), the snatch is behind the clean & jerk.
// Squat sets sit where real triples/fives do (Epley consistent), so squat 1RM estimates land near SAMPLE_PEAKS.
import type { HevyWorkout, HevySet } from "../core/types.ts";

export const SAMPLE_LABEL = "Sample lifter";
export const SAMPLE_PEAKS = { snatch: 82, cleanJerk: 108, clean: 111, frontSquat: 127, backSquat: 148, powerSnatch: 71 };

function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const r1 = (kg: number) => Math.round(kg); // loads to the kilo, like a lifter with change plates

// Hevy template ids are placeholders until exercise_templates.json exists; matching is by title.
const TPL: Record<string, string> = {
  "Snatch": "demo-snatch", "Clean and Jerk": "demo-cj", "Clean": "demo-clean", "Front Squat": "demo-fs",
  "Squat (Barbell)": "demo-bs", "Power Snatch": "demo-psn", "Snatch Pull": "demo-snp", "Clean Pull": "demo-clp",
};

/** Block intensity by week (fraction of the end of block best): two waves, deload in week 8, test in week 16. */
const WAVE = [0.80, 0.83, 0.86, 0.88, 0.84, 0.87, 0.90, 0.78, 0.84, 0.88, 0.91, 0.93, 0.89, 0.94, 0.86, 1.0];

export function sampleWorkouts(end: Date = new Date(), seed = 20261222): HevyWorkout[] {
  const rand = rng(seed);
  const out: HevyWorkout[] = [];
  const weeks = WAVE.length;
  const start = new Date(end.getTime() - weeks * 7 * 864e5);
  let n = 0;
  for (let w = 0; w < weeks; w++) {
    const k = WAVE[w];
    const days = [0, 2, 4, 5]; // Mon, Wed, Fri, Sat; one session skipped now and then
    for (const d of days) {
      if (rand() < 0.07 && w !== weeks - 1) continue;
      const date = new Date(start.getTime() + (w * 7 + d) * 864e5);
      date.setUTCHours(d === 5 ? 9 : 17, Math.floor(rand() * 50), 0, 0);
      if (date > end) continue;
      const ex: Array<[string, HevySet[]]> = [];
      const sets = (title: string, best: number, plan: Array<[number, number, number]>, missP = 0) => {
        const s: HevySet[] = [];
        // warmups
        for (const p of [0.5, 0.6, 0.7]) s.push({ index: s.length, type: "warmup", weight_kg: r1(best * p), reps: 2 });
        for (const [pct, reps, count] of plan) {
          for (let i = 0; i < count; i++) {
            const kg = r1(best * pct * k);
            const miss = missP > 0 && pct < 1 && reps === 1 && pct * k >= 0.85 && rand() < missP;
            s.push({ index: s.length, type: miss ? "failure" : "normal", weight_kg: kg, reps: miss ? 0 : reps, rpe: null });
          }
        }
        ex.push([title, s]);
      };
      const P = SAMPLE_PEAKS;
      const testWeek = w === weeks - 1;
      if (d === 0) { // snatch day
        sets("Snatch", P.snatch, testWeek ? [[0.9, 1, 1], [0.95, 1, 1], [1.0, 1, 1]] : [[0.9, 2, 2], [0.95, 1, 2], [1.0, 1, 1]], 0.35);
        sets("Snatch Pull", P.snatch, [[1.05, 3, 3]]);
        sets("Squat (Barbell)", P.backSquat, [[0.8, 5, 3]]);
      } else if (d === 2) { // C&J day
        sets("Clean and Jerk", P.cleanJerk, testWeek ? [[0.9, 1, 1], [0.95, 1, 1], [1.0, 1, 1]] : [[0.88, 1, 3], [0.94, 1, 1], [1.0, 1, 1]], 0.15);
        sets("Front Squat", P.frontSquat, [[0.86, 3, 4]]);
      } else if (d === 4) { // light technique
        // technique work under 70% (QA 10: real lifters do lots of it); missP 0 keeps the seeded rand() sequence unchanged
        sets("Snatch", P.snatch, [[0.68, 3, 3]]);
        sets("Clean and Jerk", P.cleanJerk, [[0.68, 2, 3]]);
        sets("Power Snatch", P.powerSnatch, [[0.9, 2, 4]]);
        sets("Clean", P.clean, [[0.65, 2, 2], [0.85, 2, 4]]);
        sets("Clean Pull", P.clean, [[1.0, 3, 3]]);
      } else { // Saturday heavy
        sets("Snatch", P.snatch, [[0.92, 1, 4]], 0.3);
        sets("Clean", P.clean, testWeek ? [[1.0, 1, 1]] : [[0.92, 1, 3]], 0.1);
        sets("Squat (Barbell)", P.backSquat, testWeek ? [[0.9, 1, 1], [1.0, 1, 1]] : [[0.88, 3, 3]]);
      }
      if (!ex.length) continue;
      n++;
      out.push({
        id: `sample-${String(n).padStart(3, "0")}`,
        title: ["Snatch + squat", "", "Clean & jerk + FS", "", "Technique", "Heavy singles"][d] || "Session",
        start_time: date.toISOString(),
        exercises: ex.map(([title, s], i) => ({ index: i, title, exercise_template_id: TPL[title], sets: s })),
      });
    }
  }
  return out.reverse(); // Hevy lists newest first
}
