// Daily habits and routines (pure). Weekdays: 0 = Monday … 6 = Sunday.
import { addDays, weekdayIndex } from "@/lib/time";

export type Habit = { id: string; name: string; emoji: string | null; days: number[]; target: number; active: boolean; sort: number };
export type HabitCheck = { habit_id: string; day: string; count: number };
export type Routine = { id: string; name: string; at: string; days: number[]; active: boolean; sort: number };
export type RoutineStep = { id: string; routine_id: string; text: string; minutes: number | null; sort: number };

export const WEEKDAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export const isOn = (h: { days: number[]; active: boolean }, day: string) => h.active && h.days.includes(weekdayIndex(day));

export function daysLabel(days: number[]) {
  const d = [...days].sort();
  if (d.length === 7) return "Every day";
  if (d.join() === "0,1,2,3,4") return "Weekdays";
  if (d.join() === "5,6") return "Weekends";
  return d.map((i) => WEEKDAY_SHORT[i]).join(", ");
}

/** Count checked for a habit on a day. */
export const countOn = (checks: HabitCheck[], habitId: string, day: string) => checks.find((c) => c.habit_id === habitId && c.day === day)?.count ?? 0;

/**
 * The current streak: days on the habit's schedule hit in a row, counting back from today.
 * Today only counts once it's done (an unfinished today doesn't break the streak).
 */
export function streak(h: Habit, checks: HabitCheck[], today: string, maxDays = 400) {
  const done = new Map(checks.filter((c) => c.habit_id === h.id).map((c) => [c.day, c.count]));
  let n = 0;
  for (let i = 0, d = today; i < maxDays; i++, d = addDays(d, -1)) {
    if (!h.days.includes(weekdayIndex(d))) continue;
    if ((done.get(d) ?? 0) >= h.target) n++;
    else if (d !== today) break;
  }
  return n;
}

/** The longest run of scheduled days hit, in the checks given. */
export function bestStreak(h: Habit, checks: HabitCheck[], from: string, to: string) {
  const done = new Map(checks.filter((c) => c.habit_id === h.id).map((c) => [c.day, c.count]));
  let best = 0;
  let run = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (!h.days.includes(weekdayIndex(d))) continue;
    if ((done.get(d) ?? 0) >= h.target) best = Math.max(best, ++run);
    else if (d !== to) run = 0;
  }
  return best;
}

/** Hit rate over a range of scheduled days (today counts only if done). */
export function hitRate(h: Habit, checks: HabitCheck[], from: string, to: string) {
  let due = 0;
  let hit = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (!h.days.includes(weekdayIndex(d))) continue;
    const ok = countOn(checks, h.id, d) >= h.target;
    if (d === to && !ok) continue;
    due++;
    if (ok) hit++;
  }
  return { due, hit };
}

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/**
 * Which routines show on Today right now: from an hour before their time until 3 hours after,
 * unless every step is done. Earliest first.
 */
export function routinesNow(routines: Routine[], steps: RoutineStep[], doneSteps: Set<string>, day: string, nowMin: number) {
  return routines
    .filter((r) => isOn(r, day))
    .filter((r) => {
      const at = toMin(r.at);
      const mine = steps.filter((s) => s.routine_id === r.id);
      return nowMin >= at - 60 && nowMin <= at + 180 && mine.length > 0 && mine.some((s) => !doneSteps.has(s.id));
    })
    .sort((a, b) => a.at.localeCompare(b.at));
}

// ---- mood & energy -------------------------------------------------------------------------------

export type Checkin = { day: string; mood: number | null; energy: number | null; note: string | null };
export const MOODS = ["😞", "🙁", "😐", "🙂", "😄"];
export const MOOD_WORDS = ["Rough", "Low", "Okay", "Good", "Great"];
export const ENERGY_WORDS = ["Drained", "Tired", "Fine", "Good", "Full"];

const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);

/**
 * Average mood and energy on days with vs without something (slept 7h+, went to the gym, a busy day).
 * Needs at least 3 days on each side to say anything.
 */
export function compare(checkins: Checkin[], has: (day: string) => boolean | null) {
  const yes: Checkin[] = [];
  const no: Checkin[] = [];
  for (const c of checkins) {
    const h = has(c.day);
    if (h === null) continue;
    (h ? yes : no).push(c);
  }
  if (yes.length < 3 || no.length < 3) return null;
  const pick = (cs: Checkin[], k: "mood" | "energy") => avg(cs.map((c) => c[k]).filter((x): x is number => x != null));
  return {
    days: [yes.length, no.length] as const,
    mood: [pick(yes, "mood"), pick(no, "mood")] as const,
    energy: [pick(yes, "energy"), pick(no, "energy")] as const,
  };
}
