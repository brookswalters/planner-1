// Journal: types and small views. The journal is private: only "days journaled" leaves this module.
import { addDays } from "./time";

export type JournalEntry = { id: string; day: string; line: string | null; entry: string | null };

const wrote = (e: JournalEntry) => !!(e.line?.trim() || e.entry?.trim());

/** Days in a row with something written, ending today (or yesterday, if today is still blank). */
export function journalStreak(entries: JournalEntry[], today: string): number {
  const days = new Set(entries.filter(wrote).map((e) => e.day));
  let d = days.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (days.has(d)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

/** Days journaled between from and to (inclusive): the only journal number the weekly review gets. */
export function daysJournaled(entries: Pick<JournalEntry, "day" | "line" | "entry">[], from: string, to: string): number {
  return new Set(entries.filter((e) => e.day >= from && e.day <= to && (e.line?.trim() || e.entry?.trim())).map((e) => e.day)).size;
}
