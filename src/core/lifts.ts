// Map Hevy exercise titles to the lifts this app reasons about.
// Until exercise_templates.json is fetched (setup session), match by normalised title.
// Users can map custom exercises once; that map lives in their cookie and is passed in as `custom`.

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
  [/^power snatch/, "powerSnatch"],
  [/^hang (power )?snatch/, "hangSnatch"],
  [/^overhead squat/, "overheadSquat"],
  [/^(squat )?snatch( barbell)?$/, "snatch"],
  [/^(squat )?clean and (split |push |power )?jerk( barbell)?$/, "cleanJerk"],
  [/^power clean/, "powerClean"],
  [/^hang (power )?clean/, "hangClean"],
  [/^(squat )?clean( barbell)?$/, "clean"],
  [/^(split |push |power )?jerk( barbell)?$/, "jerk"],
  [/^front squat/, "frontSquat"],
  [/^(back )?squat( barbell)?$/, "backSquat"],
  [/^(high bar |low bar )?back squat/, "backSquat"],
];

export function liftOf(title: string, templateId?: string, custom: Record<string, LiftKey> = {}): LiftKey | null {
  if (templateId && custom[templateId]) return custom[templateId];
  const t = norm(title);
  for (const [re, key] of RULES) if (re.test(t)) return key;
  return null;
}
