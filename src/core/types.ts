// Subset of the Hevy API schema (research/openapi.json) that the maths needs.
export interface HevySet {
  index: number;
  type: "normal" | "warmup" | "dropset" | "failure" | string;
  weight_kg: number | null;
  reps: number | null;
  rpe?: number | null;
}
export interface HevyExercise {
  index: number;
  title: string;
  exercise_template_id: string;
  sets: HevySet[];
}
export interface HevyWorkout {
  id: string;
  title: string;
  start_time: string;
  exercises: HevyExercise[];
}
// A pointer back to the exact set a number came from (every number links to its sets).
export interface SetRef {
  workoutId: string;
  workoutTitle: string;
  date: string; // ISO start_time
  exerciseIndex: number;
  setIndex: number;
  weightKg: number;
  reps: number;
  /** Set when weightKg is an estimated 1 rep max (Epley) from this real set, not a lifted weight. */
  estFrom?: { weightKg: number; reps: number };
}
