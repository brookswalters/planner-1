// Us: the space two people share. Pure helpers. Only what's put in Us is shared between the two.
import { daysBetween } from "./time";

export type Couple = { id: string; a: string; b: string | null; invite_code: string | null };
export type UsItem = {
  id: string;
  kind: "idea" | "plan" | "handle";
  title: string;
  notes: string | null;
  day: string | null;
  start_time: string | null;
  end_time: string | null;
  who: string | null;
  done: boolean;
  created_by: string;
  created_at: string;
};
export type UsDate = { id: string; title: string; on_date: string; yearly: boolean };

const leap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** The next time a date comes around (today counts). Feb 29 falls on Feb 28 in other years. */
export function nextOccurrence(d: Pick<UsDate, "on_date" | "yearly">, today: string): string | null {
  if (!d.yearly) return d.on_date >= today ? d.on_date : null;
  const [, m, day] = d.on_date.split("-").map(Number);
  for (let y = +today.slice(0, 4); y <= +today.slice(0, 4) + 1; y++) {
    const dd = m === 2 && day === 29 && !leap(y) ? 28 : day;
    const s = `${y}-${String(m).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
    if (s >= today) return s;
  }
  return null;
}

/** "Today!", "Tomorrow", "in 12 days", plus "(3 years)" for a yearly date that started in the past. */
export function countdown(d: Pick<UsDate, "on_date" | "yearly">, today: string): { next: string; days: number; label: string } | null {
  const next = nextOccurrence(d, today);
  if (!next) return null;
  const days = daysBetween(today, next);
  const years = d.yearly ? +next.slice(0, 4) - +d.on_date.slice(0, 4) : 0;
  const when = days === 0 ? "Today!" : days === 1 ? "Tomorrow" : `In ${days} days`;
  return { next, days, label: years > 0 ? `${when} · ${years} year${years === 1 ? "" : "s"}` : when };
}

/** Upcoming countdowns, soonest first. */
export function countdowns(dates: UsDate[], today: string) {
  return dates
    .map((d) => ({ d, c: countdown(d, today) }))
    .filter((x): x is { d: UsDate; c: NonNullable<ReturnType<typeof countdown>> } => !!x.c)
    .sort((a, b) => a.c.days - b.c.days);
}

/** Plans still coming (today or later, not done), soonest first; then ones with no day. */
export function upcomingPlans(items: UsItem[], today: string) {
  return items
    .filter((i) => i.kind === "plan" && !i.done && (!i.day || i.day >= today))
    .sort((a, b) => (a.day ?? "9999").localeCompare(b.day ?? "9999") || (a.start_time ?? "").localeCompare(b.start_time ?? ""));
}

/** A random idea, never the same one twice in a row when there's a choice. */
export function surprise(ideas: UsItem[], last: string | null, rnd: () => number = Math.random): UsItem | null {
  const pool = ideas.length > 1 ? ideas.filter((i) => i.id !== last) : ideas;
  return pool.length ? pool[Math.floor(rnd() * pool.length)] : null;
}

/** A readable invite code: 6 letters/digits, no look-alikes (0/O, 1/I/L). */
export function makeCode(rnd: () => number = Math.random): string {
  const abc = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 6 }, () => abc[Math.floor(rnd() * abc.length)]).join("");
}
