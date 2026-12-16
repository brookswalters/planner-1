// Trips: types, the starter packing list, dates, and the budget check against Money. Pure.
import { addDays, daysBetween } from "./time";

export type Trip = {
  id: string;
  destination: string;
  start_on: string | null;
  end_on: string | null;
  budget: number | null;
  money_category: string;
  people: string[];
  notes: string | null;
  memory_id: string | null;
  created_at: string;
  /** Travel that blocks the timeline: leaving on the first day, heading home on the last ("HH:MM[:SS]"). */
  leave_time?: string | null;
  leave_min?: number | null;
  back_time?: string | null;
  back_min?: number | null;
};
export type TripItem = {
  id: string;
  trip_id: string;
  kind: "pack" | "todo";
  title: string;
  category: string | null;
  due_on: string | null;
  done: boolean;
  sort: number;
};
export type PackTemplateItem = { id?: string; title: string; category: string | null; sort: number };

export const PACK_CATEGORIES = ["Clothes", "Toiletries", "Tech", "Documents", "Hank", "Other"];

/** Used for "Start from my list" until a list of your own is saved. */
export const PACK_STARTER: PackTemplateItem[] = [
  ["Clothes", ["Shirts", "Pants / shorts", "Underwear & socks", "Sleepwear", "Jacket", "Shoes"]],
  ["Toiletries", ["Toothbrush & toothpaste", "Deodorant", "Razor", "Meds", "Sunscreen"]],
  ["Tech", ["Phone charger", "Headphones", "iPad + charger", "Battery pack"]],
  ["Documents", ["Wallet & ID", "Tickets / confirmations"]],
  ["Hank", ["Hank's food", "Leash & bags", "Hank's meds", "Boarding / sitter set"]],
]
  .flatMap(([cat, items]) => (items as string[]).map((title) => ({ title, category: cat as string })))
  .map((x, i) => ({ ...x, sort: i }));

/** Upcoming (or no dates yet), happening now, or over. */
export function tripPhase(t: Pick<Trip, "start_on" | "end_on">, today: string): "planning" | "now" | "past" {
  if (!t.start_on) return "planning";
  const end = t.end_on ?? t.start_on;
  if (today > end) return "past";
  if (today >= t.start_on) return "now";
  return "planning";
}

/** "in 12 days", "tomorrow", "day 2 of 4", "3 nights" etc. */
export function tripWhen(t: Pick<Trip, "start_on" | "end_on">, today: string): string {
  if (!t.start_on) return "No dates yet";
  const end = t.end_on ?? t.start_on;
  const nights = daysBetween(t.start_on, end);
  const len = nights > 0 ? `${nights} night${nights === 1 ? "" : "s"}` : "day trip";
  const phase = tripPhase(t, today);
  if (phase === "now") return `Day ${daysBetween(t.start_on, today) + 1} of ${nights + 1}`;
  if (phase === "past") return len;
  const n = daysBetween(today, t.start_on);
  return `${n === 1 ? "Tomorrow" : `In ${n} days`} · ${len}`;
}

export function dateRange(start: string | null, end: string | null): string {
  if (!start) return "";
  const f = (d: string, withYear: boolean) => {
    const [y, m, dd] = d.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, dd)).toLocaleDateString("en-US", {
      timeZone: "UTC",
      month: "short",
      day: "numeric",
      ...(withYear ? { year: "numeric" } : {}),
    });
  };
  if (!end || end === start) return f(start, true);
  if (start.slice(0, 4) !== end.slice(0, 4)) return `${f(start, true)} – ${f(end, true)}`;
  if (start.slice(0, 7) === end.slice(0, 7)) return `${f(start, false)}–${Number(end.slice(8))}, ${start.slice(0, 4)}`;
  return `${f(start, false)} – ${f(end, true)}`;
}

export type Txn = { posted_on: string; category: string; amount: number };

/**
 * What the trip has cost so far, from Money: the trip's category (Travel) in the 120 days before it
 * (flights, hotels booked ahead), plus everything spent while away.
 */
export function tripSpend(t: Pick<Trip, "start_on" | "end_on" | "money_category">, txns: Txn[]) {
  if (!t.start_on) return { before: 0, during: 0, total: 0 };
  const end = t.end_on ?? t.start_on;
  const from = addDays(t.start_on, -120);
  let before = 0;
  let during = 0;
  for (const x of txns) {
    const spent = -Number(x.amount);
    if (!(spent > 0)) continue;
    if (x.posted_on >= t.start_on && x.posted_on <= end) during += spent;
    else if (x.posted_on >= from && x.posted_on < t.start_on && x.category.toLowerCase() === t.money_category.toLowerCase())
      before += spent;
  }
  const r = (n: number) => Math.round(n * 100) / 100;
  return { before: r(before), during: r(during), total: r(before + during) };
}

/** The memory a finished trip becomes. */
export function tripMemory(t: Trip) {
  const nights = t.start_on && t.end_on ? daysBetween(t.start_on, t.end_on) : 0;
  const bits = [
    t.start_on ? dateRange(t.start_on, t.end_on) : null,
    nights > 0 ? `${nights} night${nights === 1 ? "" : "s"}` : null,
    t.notes?.trim() || null,
  ];
  return {
    kind: "trip" as const,
    title: `Trip to ${t.destination}`,
    happened_on: t.start_on ?? t.created_at.slice(0, 10),
    place: t.destination,
    people: t.people,
    notes: bits.filter(Boolean).join(" · ") || null,
    rating: null,
    details: { source: "trips", trip_id: t.id, end_on: t.end_on },
  };
}

/** Packed n of m, to-dos done n of m. */
export function tripProgress(items: TripItem[]) {
  const pack = items.filter((i) => i.kind === "pack");
  const todo = items.filter((i) => i.kind === "todo");
  return { packed: pack.filter((i) => i.done).length, pack: pack.length, done: todo.filter((i) => i.done).length, todo: todo.length };
}

/** The trip to show on Today: one going on now, else the next one starting within 30 days. */
export function tripForToday<T extends Pick<Trip, "start_on" | "end_on">>(trips: T[], today: string): T | null {
  const now = trips.find((t) => tripPhase(t, today) === "now");
  if (now) return now;
  const soon = trips
    .filter((t) => t.start_on && t.start_on > today && daysBetween(today, t.start_on) <= 30)
    .sort((a, b) => a.start_on!.localeCompare(b.start_on!));
  return soon[0] ?? null;
}

/** Packing items from another trip that this one doesn't have yet (by name). */
export function packFrom<T extends Pick<TripItem, "kind" | "title" | "category">>(src: T[], have: Pick<TripItem, "title">[]): T[] {
  const seen = new Set(have.map((i) => i.title.trim().toLowerCase()));
  const out: T[] = [];
  for (const i of src) {
    const k = i.title.trim().toLowerCase();
    if (i.kind !== "pack" || seen.has(k)) continue;
    seen.add(k);
    out.push(i);
  }
  return out;
}
