// Month calendar: which days to show and what lands on each (pure; the page loads the rows).
import type { DueRow } from "@/lib/calendar-due";
import { isDayDeadline } from "@/lib/due";
import { addDays, ctDateOf, ctMinutesOf, weekdayIndex } from "@/lib/time";
import type { Area } from "@/lib/types";

export type CalKind = "task" | "due" | "event" | "trip" | "date" | "money" | "renew" | "sports";
export const KINDS: { id: CalKind; label: string }[] = [
  { id: "task", label: "Tasks" },
  { id: "due", label: "Deadlines" },
  { id: "event", label: "Calendar" },
  { id: "trip", label: "Trips" },
  { id: "date", label: "Birthdays & dates" },
  { id: "money", label: "Bills & pay" },
  { id: "renew", label: "Renewals & check-ups" },
  { id: "sports", label: "Sports" },
];

export type CalItem = {
  key: string;
  day: string;
  kind: CalKind;
  title: string;
  /** Minutes after midnight (Chicago) for timed things; null for all-day. */
  min: number | null;
  area?: Area;
  done?: boolean;
  taskId?: string;
  /** events_cache id, for opening a repeating meeting or your own event. */
  eventId?: string;
  /** How long a timed thing runs, in minutes (tasks default to 30). */
  dur?: number;
  href?: string;
};

export const ym = (date: string) => date.slice(0, 7);
export function addMonthsYM(m: string, n: number) {
  const [y, mo] = m.split("-").map(Number);
  const d = new Date(Date.UTC(y, mo - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}
export const monthTitle = (m: string) =>
  new Date(m + "-01T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", month: "long", year: "numeric" });

/** Monday-first weeks covering the month: 5 or 6 rows of 7 days. */
export function monthGrid(m: string): string[] {
  const first = m + "-01";
  const start = addDays(first, -weekdayIndex(first));
  const last = addDays(addMonthsYM(m, 1) + "-01", -1);
  const end = addDays(last, 6 - weekdayIndex(last));
  const days: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) days.push(d);
  return days;
}

/** A yearly date (birthday) in a given year; Feb 29 falls on Feb 28 in other years. */
export function yearlyOn(date: string, year: number) {
  const md = date.slice(5);
  if (md === "02-29") {
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    return `${year}-${leap ? "02-29" : "02-28"}`;
  }
  return `${year}-${md}`;
}

type TaskRow = {
  id: string;
  title: string;
  area: Area;
  status: string;
  plan_date: string | null;
  start_at: string | null;
  due_at: string | null;
  duration_min?: number | null;
};
type EventRow = {
  id: string;
  title: string | null;
  start_at: string | null;
  end_at: string | null;
  all_day: boolean | null;
  calendar: string | null;
};
type TripRow = { id: string; destination: string; start_on: string | null; end_on: string | null };
type DateRow = { id: string; title: string; occasion: string | null; happens_on: string; person: string | null };
type MoneyRow = { id: string; name: string; on_date: string; amount: number; kind: string; done: boolean };

/** Fantasy drafts and contest deadlines (picks never show here). */
type SportsRow = { id: string; title: string; at: string };

export type Sources = {
  tasks: TaskRow[];
  events: EventRow[];
  trips: TripRow[];
  dates: DateRow[];
  money: MoneyRow[];
  sports?: SportsRow[];
  renew?: DueRow[];
  /** On-call days and patching days from Work → Schedule (all-day, with the calendar). */
  work?: { id: string; day: string; title: string }[];
};

const OCCASION: Record<string, string> = { birthday: "🎂", anniversary: "💞", christmas: "🎄", valentines: "💌" };

/** Everything in [from, to], grouped by day: all-day things first, then by time. */
export function buildDays(src: Sources, from: string, to: string, show: Set<CalKind>) {
  const out = new Map<string, CalItem[]>();
  const put = (it: CalItem) => {
    if (it.day < from || it.day > to || !show.has(it.kind)) return;
    const list = out.get(it.day) ?? [];
    list.push(it);
    out.set(it.day, list);
  };
  for (const t of src.tasks) {
    if (t.status === "dropped") continue;
    if (t.plan_date)
      put({
        key: `t:${t.id}`,
        day: t.plan_date,
        kind: "task",
        title: t.title,
        min: t.start_at ? ctMinutesOf(t.start_at) : null,
        area: t.area,
        done: t.status === "done",
        taskId: t.id,
        dur: t.duration_min && t.duration_min > 0 ? t.duration_min : 30,
      });
    if (t.due_at && ctDateOf(t.due_at) !== t.plan_date && t.status !== "done")
      put({
        key: `d:${t.id}`,
        day: ctDateOf(t.due_at),
        kind: "due",
        title: `Due: ${t.title}`,
        // "Due Friday" with no time sits with the day's all-day items, not at 11:59 PM
        min: isDayDeadline(t.due_at) ? null : ctMinutesOf(t.due_at),
        area: t.area,
        taskId: t.id,
      });
  }
  for (const e of src.events) {
    if (!e.start_at) continue;
    if (e.all_day) {
      // All-day events: stored as midnight-to-midnight; show on each day they cover.
      const first = e.start_at.slice(0, 10);
      const last = e.end_at ? addDays(e.end_at.slice(0, 10), -1) : first;
      for (let d = first; d <= (last < first ? first : last); d = addDays(d, 1))
        put({ key: `e:${e.id}:${d}`, day: d, kind: "event", title: e.title ?? "Busy", min: null, eventId: e.id });
    } else {
      const ms = e.end_at ? new Date(e.end_at).getTime() - new Date(e.start_at).getTime() : 0;
      put({
        key: `e:${e.id}`,
        day: ctDateOf(e.start_at),
        kind: "event",
        title: e.title ?? "Busy",
        min: ctMinutesOf(e.start_at),
        eventId: e.id,
        dur: Math.max(15, Math.min(24 * 60, Math.round(ms / 60000) || 30)),
      });
    }
  }
  for (const t of src.trips) {
    if (!t.start_on) continue;
    const end = t.end_on && t.end_on >= t.start_on ? t.end_on : t.start_on;
    for (let d = t.start_on < from ? from : t.start_on; d <= end && d <= to; d = addDays(d, 1))
      put({ key: `trip:${t.id}:${d}`, day: d, kind: "trip", title: `✈️ ${t.destination}`, min: null, href: "/trips" });
  }
  const years = [...new Set([Number(from.slice(0, 4)), Number(to.slice(0, 4))])];
  for (const r of src.dates)
    for (const y of years) {
      const day = yearlyOn(r.happens_on, y);
      const who = r.person && !r.title.toLowerCase().includes(r.person.toLowerCase()) ? `${r.person}: ` : "";
      put({
        key: `p:${r.id}:${y}`,
        day,
        kind: "date",
        title: `${OCCASION[r.occasion ?? ""] ?? "⭐"} ${who}${r.title}`,
        min: null,
        href: "/people",
      });
    }
  for (const m of src.money) {
    const sign = m.kind === "income" ? "+" : "";
    put({
      key: `m:${m.id}`,
      day: m.on_date,
      kind: "money",
      title: `${sign}$${Math.abs(Number(m.amount)).toLocaleString("en-US", { maximumFractionDigits: 0 })} ${m.name}`,
      min: null,
      done: m.done,
      href: "/money",
    });
  }
  for (const w of src.work ?? []) put({ key: `w:${w.id}`, day: w.day, kind: "event", title: w.title, min: null, href: "/work?tab=schedule" });
  for (const r of src.renew ?? []) put({ key: `r:${r.id}`, day: r.day, kind: "renew", title: r.title, min: null, href: r.href });
  for (const s of src.sports ?? [])
    put({ key: `s:${s.id}`, day: ctDateOf(s.at), kind: "sports", title: s.title, min: ctMinutesOf(s.at), href: "/sports", dur: 30 });
  const rank: Record<CalKind, number> = { trip: 0, date: 1, money: 2, renew: 3, event: 4, sports: 5, due: 6, task: 7 };
  for (const list of out.values())
    list.sort(
      (a, b) =>
        (a.min ?? -1) - (b.min ?? -1) ||
        rank[a.kind] - rank[b.kind] ||
        Number(!!a.done) - Number(!!b.done) ||
        a.title.localeCompare(b.title),
    );
  return out;
}

/** Moving a task to another day keeps its time of day. */
export function moveTask(
  t: { plan_date: string | null; start_at: string | null },
  day: string,
  ctToISO: (d: string, min: number) => string,
) {
  return { plan_date: day, start_at: t.start_at ? ctToISO(day, ctMinutesOf(t.start_at)) : null };
}

/** Planned minutes on a day: timed meetings plus tasks you still have to do (30 min when no length is set). */
export function dayLoad(items: CalItem[]) {
  let min = 0;
  for (const it of items) {
    if (it.kind === "event" && it.min != null) min += it.dur ?? 30;
    else if (it.kind === "task" && !it.done) min += it.dur ?? 30;
  }
  return min;
}

export type Load = "light" | "busy" | "packed";
/** Busy from 5 planned hours, packed from 8. */
export const loadLevel = (min: number): Load => (min >= 8 * 60 ? "packed" : min >= 5 * 60 ? "busy" : "light");
export const hoursLabel = (min: number) => `${Math.round(min / 30) / 2}h`;
