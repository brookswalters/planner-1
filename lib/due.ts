// Deadlines. A day-only deadline ("by Friday") is stored at 11:59 PM Central that day: it shows as
// "Due Fri" with no time, goes to Notion as a plain date, and doesn't set off a late-night reminder.
import { ctDateOf, ctMinutesOf, ctToISO, daysBetween, formatTimeOf, prettyDate } from "./time";

export const DAY_END = 23 * 60 + 59;

export const dueOnDay = (date: string) => ctToISO(date, DAY_END);
export const isDayDeadline = (iso: string) => ctMinutesOf(iso) === DAY_END;

/** "Due today", "Due Fri", "Due Dec 24 · 5:00 PM", and how close it is. */
export function dueLabel(iso: string, today: string): { text: string; tone: "late" | "soon" | "later" } {
  const day = ctDateOf(iso);
  const diff = daysBetween(today, day);
  const when = prettyDate(day, today);
  const dayText = diff === 0 ? "today" : diff === 1 ? "tomorrow" : diff === -1 ? "yesterday" : diff > 1 && diff < 7 ? when.split(",")[0] : when.replace(/^\w+, /, "");
  const time = isDayDeadline(iso) ? "" : ` · ${formatTimeOf(iso)}`;
  const late = diff < 0 || (diff === 0 && !isDayDeadline(iso) && Date.parse(iso) < Date.now());
  return { text: `${late && diff < 0 ? "Overdue · was due" : "Due"} ${dayText}${time}`, tone: late ? "late" : diff <= 1 ? "soon" : "later" };
}

/** Same deadline on another day, keeping its time of day (or day-only). */
export const moveDue = (iso: string | null, date: string) => (iso ? ctToISO(date, ctMinutesOf(iso)) : dueOnDay(date));

/** The CSS for a due badge. */
export const DUE_TONE = {
  late: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200",
  soon: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  later: "bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-300",
} as const;
