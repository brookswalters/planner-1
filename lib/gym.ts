// Gym: pure helpers for workouts, sets, routines and progress. Owner-only data, never sent to Claude.
import { addDays, weekDates } from "./time";

export type ExerciseKind = "strength" | "bodyweight" | "cardio";
export type Exercise = { id: string; name: string; kind: ExerciseKind };
export type Routine = {
  id: string;
  name: string;
  weekdays: number[]; // 0 = Monday … 6 = Sunday
  start_time: string | null; // "HH:MM"
  exercise_ids: string[];
  active: boolean;
  sort: number;
};
export type WorkoutKind = "lift" | "run" | "walk" | "bike" | "swim" | "class" | "sport" | "other" | "sauna" | "steam" | "cold" | "hottub";
/** `recovery`: sauna and the like. Logged and counted on their own, not toward the weekly workout goal. */
export const WORKOUT_KINDS: { id: WorkoutKind; label: string; emoji: string; distance: boolean; recovery?: boolean }[] = [
  { id: "lift", label: "Lift", emoji: "🏋️", distance: false },
  { id: "run", label: "Run", emoji: "🏃", distance: true },
  { id: "walk", label: "Walk", emoji: "🚶", distance: true },
  { id: "bike", label: "Bike", emoji: "🚴", distance: true },
  { id: "swim", label: "Swim", emoji: "🏊", distance: true },
  { id: "class", label: "Class", emoji: "🧘", distance: false },
  { id: "sport", label: "Sport", emoji: "🏀", distance: false },
  { id: "other", label: "Other", emoji: "💪", distance: false },
  { id: "sauna", label: "Sauna", emoji: "🧖", distance: false, recovery: true },
  { id: "steam", label: "Steam room", emoji: "♨️", distance: false, recovery: true },
  { id: "cold", label: "Cold plunge", emoji: "🧊", distance: false, recovery: true },
  { id: "hottub", label: "Hot tub", emoji: "🛁", distance: false, recovery: true },
];
export const isRecovery = (k: string) => !!WORKOUT_KINDS.find((x) => x.id === k)?.recovery;

/** Sauna, steam, cold plunge and hot tub in a span of days: sessions, minutes, and per kind. */
export function recoveryIn(workouts: Workout[], from: string, to: string) {
  const mine = workouts.filter((w) => isRecovery(w.kind) && w.day >= from && w.day <= to);
  const byKind = new Map<WorkoutKind, { sessions: number; minutes: number }>();
  for (const w of mine) {
    const k = byKind.get(w.kind) ?? { sessions: 0, minutes: 0 };
    k.sessions++;
    k.minutes += w.minutes ?? 0;
    byKind.set(w.kind, k);
  }
  return { sessions: mine.length, minutes: mine.reduce((n, w) => n + (w.minutes ?? 0), 0), byKind };
}
export const workoutKindOf = (k: string) => WORKOUT_KINDS.find((x) => x.id === k) ?? WORKOUT_KINDS[WORKOUT_KINDS.length - 1];
export type Workout = {
  id: string;
  day: string;
  routine_id: string | null;
  kind: WorkoutKind;
  title: string;
  minutes: number | null;
  distance_mi: number | null;
  feel: number | null;
  notes: string | null;
  /** From Apple Fitness (after that SQL update): where it came from, calories and average heart rate. */
  source?: string;
  ext_id?: string | null;
  start_at?: string | null;
  place?: string | null;
  calories?: number | null;
  avg_hr?: number | null;
};
export type GymSet = { id: string; workout_id: string; exercise_id: string; sort: number; reps: number | null; weight_lbs: number | null };

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** Monday-first weekday index of a YYYY-MM-DD date. */
export const weekdayOf = (d: string) => (new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7;

export function daysLabel(days: number[]): string {
  const s = [...new Set(days)].sort((a, b) => a - b);
  if (!s.length) return "No set days";
  if (s.length === 7) return "Every day";
  if (s.join() === "0,1,2,3,4") return "Weekdays";
  if (s.join() === "5,6") return "Weekends";
  return s.map((d) => WEEKDAYS[d]).join(", ");
}

/** Estimated one-rep max (Epley). A single is itself; no weight or reps means nothing to estimate. */
export function oneRepMax(weight: number | null, reps: number | null): number | null {
  if (!weight || !reps || reps < 1) return null;
  if (reps === 1) return weight;
  return Math.round(weight * (1 + reps / 30));
}

export type Best = { weight: number; reps: number; e1rm: number; day: string; setId: string };

/** Personal bests per exercise: heaviest set (ties: more reps) and best estimated 1RM. */
export function personalBests(sets: GymSet[], workouts: Map<string, Workout>): Map<string, { heaviest: Best; strongest: Best }> {
  const out = new Map<string, { heaviest: Best; strongest: Best }>();
  for (const s of sets) {
    const w = workouts.get(s.workout_id);
    const e = oneRepMax(s.weight_lbs, s.reps);
    if (!w || e == null) continue;
    const b: Best = { weight: Number(s.weight_lbs), reps: s.reps!, e1rm: e, day: w.day, setId: s.id };
    const cur = out.get(s.exercise_id);
    if (!cur) {
      out.set(s.exercise_id, { heaviest: b, strongest: b });
      continue;
    }
    if (b.weight > cur.heaviest.weight || (b.weight === cur.heaviest.weight && b.reps > cur.heaviest.reps)) cur.heaviest = b;
    if (b.e1rm > cur.strongest.e1rm) cur.strongest = b;
  }
  return out;
}

/** Sets in a workout that beat everything before it for that exercise (by weight, or by reps at the same weight). */
export function newBests(workoutId: string, sets: GymSet[], workouts: Map<string, Workout>): Set<string> {
  const me = workouts.get(workoutId);
  if (!me) return new Set();
  const before = sets.filter((s) => {
    const w = workouts.get(s.workout_id);
    return w && s.workout_id !== workoutId && (w.day < me.day || (w.day === me.day && w.id < me.id));
  });
  const prev = personalBests(before, workouts);
  const out = new Set<string>();
  const seen = new Map<string, { weight: number; reps: number }>();
  for (const s of sets.filter((x) => x.workout_id === workoutId).sort((a, b) => a.sort - b.sort)) {
    if (s.weight_lbs == null || !s.reps) continue;
    const p = prev.get(s.exercise_id)?.heaviest;
    if (!p) continue; // the first time isn't a "best" yet
    const top = seen.get(s.exercise_id) ?? { weight: p.weight, reps: p.reps };
    const w = Number(s.weight_lbs);
    if (w > top.weight || (w === top.weight && s.reps > top.reps)) {
      out.add(s.id);
      seen.set(s.exercise_id, { weight: w, reps: s.reps });
    }
  }
  return out;
}

/** The sets from the last workout (before `beforeDay`, or any day if not given) that had this exercise. */
export function lastTime(exerciseId: string, sets: GymSet[], workouts: Map<string, Workout>, excludeWorkout?: string): { day: string; sets: GymSet[] } | null {
  let best: { day: string; id: string } | null = null;
  for (const s of sets) {
    if (s.exercise_id !== exerciseId || s.workout_id === excludeWorkout) continue;
    const w = workouts.get(s.workout_id);
    if (w && (!best || w.day > best.day || (w.day === best.day && w.id > best.id))) best = { day: w.day, id: w.id };
  }
  if (!best) return null;
  const id = best.id;
  return { day: best.day, sets: sets.filter((s) => s.workout_id === id && s.exercise_id === exerciseId).sort((a, b) => a.sort - b.sort) };
}

/** "3 × 8 @ 135", or "8, 8, 6 @ 135" when reps differ, or "135 × 5, 155 × 3" when weights differ. */
export function setsSummary(sets: GymSet[]): string {
  const done = sets.filter((s) => s.reps != null || s.weight_lbs != null);
  if (!done.length) return "";
  const weights = new Set(done.map((s) => (s.weight_lbs == null ? "" : String(Number(s.weight_lbs)))));
  const reps = done.map((s) => s.reps ?? 0);
  if (weights.size === 1) {
    const w = [...weights][0];
    const at = w ? ` @ ${w}` : "";
    return new Set(reps).size === 1 ? `${done.length} × ${reps[0]}${at}` : `${reps.join(", ")}${at}`;
  }
  return done.map((s) => `${s.weight_lbs == null ? "BW" : Number(s.weight_lbs)} × ${s.reps ?? 0}`).join(", ");
}

/** Workouts in the Monday–Sunday week of `today`, and the last `weeks` weeks' counts (oldest first). */
export function weekCounts(workouts: Workout[], today: string, weeks = 8): { thisWeek: number; history: { start: string; count: number }[] } {
  const monday = weekDates(today)[0];
  const history: { start: string; count: number }[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const start = addDays(monday, -7 * i);
    const end = addDays(start, 6);
    // Count days worked out, so two sessions in one day count once. A sauna-only day isn't a workout.
    history.push({ start, count: new Set(workouts.filter((w) => w.day >= start && w.day <= end && !isRecovery(w.kind)).map((w) => w.day)).size });
  }
  return { thisWeek: history[history.length - 1].count, history };
}

/** Weeks in a row (ending last week, plus this week once it's met) that hit the goal. */
export function goalStreak(history: { count: number }[], goal: number): number {
  let n = 0;
  const last = history.length - 1;
  if (history[last]?.count >= goal) n++;
  for (let i = last - 1; i >= 0 && history[i].count >= goal; i--) n++;
  return n;
}

/** Best estimated 1RM per workout day for one exercise, oldest first: the progress line. */
export function progressLine(exerciseId: string, sets: GymSet[], workouts: Map<string, Workout>): { day: string; value: number }[] {
  const byDay = new Map<string, number>();
  for (const s of sets) {
    if (s.exercise_id !== exerciseId) continue;
    const w = workouts.get(s.workout_id);
    const e = oneRepMax(s.weight_lbs, s.reps);
    if (!w || e == null) continue;
    byDay.set(w.day, Math.max(byDay.get(w.day) ?? 0, e));
  }
  return [...byDay].sort((a, b) => a[0].localeCompare(b[0])).map(([day, value]) => ({ day, value }));
}

/** Finds a gym bill in Money (name or category mentions the gym) for the "your share" line. */
export function isGymBill(b: { name: string; category: string | null }): boolean {
  return /\b(gym|fitness|planet fitness|ymca|anytime|crunch|lifetime|la fitness|orangetheory)\b/i.test(`${b.name} ${b.category ?? ""}`);
}
