// Plan the week: which week to plan, and the Today nudge (pure).
import { addDays, weekdayIndex } from "@/lib/time";

/** Monday to Thursday plan the rest of this week; Friday on, plan next week. */
export function planWeekStart(today: string) {
  const i = weekdayIndex(today);
  return addDays(today, i <= 3 ? -i : 7 - i);
}

/** Saturday and Sunday, until next week has its 3 priorities. */
export const showPlanNudge = (today: string, nextWeekHasPriorities: boolean) => weekdayIndex(today) >= 5 && !nextWeekHasPriorities;

/** Gym routines set for a day (weekdays: 0 = Monday … 6 = Sunday). */
export function routinesOn<T extends { weekdays: number[]; active: boolean }>(routines: T[], day: string) {
  const i = weekdayIndex(day);
  return routines.filter((r) => r.active && r.weekdays.includes(i));
}
