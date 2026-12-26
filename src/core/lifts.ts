// Map Hevy exercise titles to the lifts this app reasons about.
// Until exercise_templates.json is fetched, match by normalised title.
// Users can map custom exercises once; that map lives in their browser and is passed in as `custom`.

export type LiftKey =
  | "snatch" | "cleanJerk" | "clean" | "jerk"
  | "powerSnatch" | "powerClean" | "hangSnatch" | "hangClean"
  | "frontSquat" | "backSquat" | "overheadSquat"
  | "snatchPull" | "cleanPull";

export const LIFT_LABEL: Record<LiftKey, string> = {
  snatch: "Snatch", cleanJerk: "Clean & jerk", clean: "Clean", jerk: "Jerk",
  powerSnatch: "Power snatch", powerClean: "Power clean", hangSnatch: "Hang snatch", hangClean: "Hang clean",
  frontSquat: "Front squat", backSquat: "Back squat", overheadSquat: "Overhead squat",
  snatchPull: "Snatch pull", cleanPull: "Clean pull",
};

// Classic competition style lifts: a 1 rep "failure" set here is a missed attempt, not a grinder.
export const OLY_LIFTS: ReadonlySet<LiftKey> = new Set<LiftKey>([
  "snatch", "cleanJerk", "clean", "jerk", "powerSnatch", "powerClean", "hangSnatch", "hangClean",
]);

const norm = (s: string) => s.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();

// Order matters: more specific patterns first.
const RULES: Array<[RegExp, LiftKey]> = [
  [/^(muscle )?snatch pull/, "snatchPull"],
  [/^clean pull/, "cleanPull"],
  [/^power snatch hang\b(?!.*\bpull)/, "hangSnatch"], // "Power Snatch (Hang)" = hang power snatch, same as "Hang Power Snatch"
  [/^power clean hang\b(?!.*\bpull)/, "hangClean"],
  [/^power snatch(?!.*\bpull)/, "powerSnatch"],
  [/^(high )?hang (power |squat )?snatch(?!.*\bpull)/, "hangSnatch"], // also "High Hang Snatch", "Hang Squat Snatch"
  [/^overhead squat/, "overheadSquat"],
  [/^snatch (high )?hang\b(?!.*\bpull)/, "hangSnatch"], // position-suffix names, e.g. "Snatch (Hang)"
  [/^clean (high )?hang\b(?!.*\bpull)/, "hangClean"],
  [/^(squat )?snatch( barbell)?$/, "snatch"],
  [/^(squat )?clean and (split |push |power )?jerk( barbell)?$/, "cleanJerk"],
  [/^power clean(?!.*\bpull)/, "powerClean"],
  [/^(high )?hang (power |squat )?clean(?!.*\bpull)/, "hangClean"],
  [/^(squat )?clean( barbell)?$/, "clean"],
  [/^(split |push |power |squat )?jerk( barbell)?$/, "jerk"],
  [/^(paused? )?front squat/, "frontSquat"], // "Pause Front Squat" = "Front Squat (Paused)"
  [/^(paused? )?(back )?squat( barbell)?$/, "backSquat"],
  [/^(paused? )?(high bar |low bar )?back squat/, "backSquat"],
  [/^(high bar|low bar) squat( barbell)?$/, "backSquat"],
];

// Hevy names equipment variants with a suffix, e.g. "Front Squat (Dumbbell)", "Power Clean (Kettlebell)",
// "Front Squat (Smith Machine)". Only barbell lifts belong in bests, ratios and zones, so any other
// equipment word rules a title out (a custom mapping, checked first, still wins).
const NOT_BARBELL = /\b(dumbbells?|db|kettlebells?|kb|smith|machine|cable|band|banded|bands|landmine|trap bar|hex bar|sandbag|bodyweight|ez bar|safety bar|ssb|plate|medicine ball|resistance|pvc|dowel|stick|broomstick|broom)\b/;

export function liftOf(title: string, templateId?: string, custom: Record<string, LiftKey> = {}): LiftKey | null {
  if (templateId && custom[templateId]) return custom[templateId];
  const t = norm(title);
  if (NOT_BARBELL.test(t)) return null;
  for (const [re, key] of RULES) if (re.test(t)) return key;
  return null;
}
