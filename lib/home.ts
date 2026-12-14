// Home: upkeep and the cleaning schedule. Pure functions shared by the page and tests.
import { addDays, daysBetween, weekdayIndex } from "./time";

export type Unit = "days" | "weeks" | "months";
export type Assignee = "me" | "roommate" | "rotate";

export type UpkeepItem = {
  id: string;
  user_id?: string;
  name: string;
  category: "upkeep" | "cleaning";
  room: string | null;
  every_n: number;
  unit: Unit;
  weekday: number | null; // 0 = Monday
  season: string | null;
  last_done: string | null;
  next_due: string | null;
  est_min: number;
  assignee: Assignee;
  turn: "me" | "roommate";
  notes: string | null;
  active: boolean;
  sort: number;
};

export type HomeSettings = { user_id?: string; clean_minutes: number; roommate: string | null; set_up_at: string | null };

export const ROOMS = ["Kitchen", "Bathroom", "Living room", "Bedroom", "Entry / laundry", "Hank"] as const;
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

export const isDaily = (i: Pick<UpkeepItem, "unit" | "every_n">) => i.unit === "days" && i.every_n === 1;

export function freqLabel(i: Pick<UpkeepItem, "every_n" | "unit" | "weekday">): string {
  const day = i.weekday !== null && i.unit === "weeks" ? ` · ${WEEKDAYS[i.weekday]}` : "";
  if (i.unit === "days") return i.every_n === 1 ? "Every day" : `Every ${i.every_n} days`;
  if (i.unit === "weeks") return (i.every_n === 1 ? "Weekly" : `Every ${i.every_n} weeks`) + day;
  if (i.every_n === 12) return "Yearly";
  return i.every_n === 1 ? "Monthly" : `Every ${i.every_n} months`;
}

/** Whose turn it is, for the label ("Austin's turn"); null when it's yours. */
export function turnOf(i: Pick<UpkeepItem, "assignee" | "turn">, roommate: string | null): string | null {
  if (!roommate) return null;
  if (i.assignee === "roommate" || (i.assignee === "rotate" && i.turn === "roommate")) return roommate;
  return null;
}

/** The first date on or after `from` that falls on `weekday` (0 = Monday). */
export function nextWeekday(from: string, weekday: number): string {
  return addDays(from, (weekday - weekdayIndex(from) + 7) % 7);
}

/** Same rule as the database's upkeep_next_due: weekly jobs keep their weekday. */
export function nextDue(i: Pick<UpkeepItem, "every_n" | "unit" | "weekday">, done: string): string {
  if (i.unit === "weeks" && i.weekday !== null) return nextWeekday(addDays(done, i.every_n * 7 - 3), i.weekday);
  if (i.unit === "weeks") return addDays(done, i.every_n * 7);
  if (i.unit === "months") {
    const [y, m, d] = done.split("-").map(Number);
    const target = new Date(Date.UTC(y, m - 1 + i.every_n, 1));
    const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
    return `${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
  }
  return addDays(done, i.every_n);
}

/** Minutes of weekly cleaning on each weekday (Mon..Sun), for the "spread the load" row. */
export function weeklyLoad(items: Pick<UpkeepItem, "category" | "unit" | "every_n" | "weekday" | "est_min" | "active">[]): number[] {
  const load = [0, 0, 0, 0, 0, 0, 0];
  for (const i of items) {
    if (!i.active || i.category !== "cleaning" || i.unit !== "weeks" || i.weekday === null) continue;
    load[i.weekday] += i.est_min / i.every_n;
  }
  return load.map((m) => Math.round(m));
}

/** Give weekly jobs without a day the lightest weekday (by minutes), so they don't pile up on one day. */
export function spreadWeekdays<T extends Pick<UpkeepItem, "category" | "unit" | "every_n" | "weekday" | "est_min" | "active">>(
  items: T[],
): T[] {
  const out = items.map((i) => ({ ...i }));
  const load = weeklyLoad(out);
  for (const i of out
    .filter((x) => x.category === "cleaning" && x.unit === "weeks" && x.weekday === null)
    .sort((a, b) => b.est_min - a.est_min)) {
    const day = load.indexOf(Math.min(...load));
    i.weekday = day;
    load[day] += i.est_min / i.every_n;
  }
  return out;
}

type DueItem = Pick<UpkeepItem, "id" | "name" | "category" | "next_due" | "est_min" | "active">;

/** The 15-minute reset: the most overdue cleaning jobs that fit in the time, biggest overdue first. */
export function resetPicks<T extends DueItem>(items: T[], today: string, minutes = 15): T[] {
  const due = items
    .filter((i) => i.active && i.category === "cleaning" && i.next_due && i.next_due <= today && i.est_min <= minutes)
    .sort((a, b) => a.next_due!.localeCompare(b.next_due!) || a.est_min - b.est_min);
  const picks: T[] = [];
  let used = 0;
  for (const i of due) {
    if (used + i.est_min > minutes) continue;
    picks.push(i);
    used += i.est_min;
  }
  return picks;
}

export const overdueDays = (i: Pick<UpkeepItem, "next_due">, today: string) =>
  i.next_due && i.next_due < today ? daysBetween(i.next_due, today) : 0;

// ---- Starter list (editable after setup) ---------------------------------------------------------

export type Starter = Omit<UpkeepItem, "id" | "last_done" | "next_due" | "turn" | "notes" | "active" | "sort"> & {
  group: "Daily" | "Weekly" | "Monthly" | "Seasonal" | "Upkeep";
  first: (today: string, k: number) => string; // first due date; k = its place in its group
  hank?: boolean;
  shared?: boolean; // a shared space: suggest taking turns when there's a roommate
};

const C = (
  group: Starter["group"],
  name: string,
  room: string,
  every_n: number,
  unit: Unit,
  est_min: number,
  extra: Partial<Starter> = {},
): Starter => ({
  group,
  name,
  room,
  every_n,
  unit,
  est_min,
  category: "cleaning",
  weekday: null,
  season: group === "Seasonal" ? "every season" : null,
  assignee: "me",
  first: group === "Daily" ? (t) => t : group === "Monthly" ? (t, k) => addDays(t, 3 + 4 * k) : (t, k) => addDays(t, 10 + 15 * k),
  ...extra,
});

/** "Next Oct 15" style first dates for yearly jobs. */
const nextOn = (mmdd: string) => (t: string) => {
  const y = Number(t.slice(0, 4));
  const d = `${y}-${mmdd}`;
  return d >= t ? d : `${y + 1}-${mmdd}`;
};

export const STARTER: Starter[] = [
  C("Daily", "Dishes / run the dishwasher", "Kitchen", 1, "days", 5),
  C("Daily", "Wipe counters", "Kitchen", 1, "days", 2),
  C("Daily", "Quick tidy", "Living room", 1, "days", 5),
  C("Daily", "Hank's food & water bowls", "Hank", 1, "days", 2, { hank: true }),
  C("Weekly", "Bathroom: toilet, sink, shower", "Bathroom", 1, "weeks", 25, { weekday: 1, shared: true }),
  C("Weekly", "Vacuum + mop", "Living room", 1, "weeks", 30, { weekday: 3, shared: true }),
  C("Weekly", "Change sheets", "Bedroom", 1, "weeks", 10, { weekday: 6 }),
  C("Weekly", "Trash + recycling out", "Entry / laundry", 1, "weeks", 5, { weekday: 0, shared: true }),
  C("Weekly", "Wipe kitchen appliances", "Kitchen", 1, "weeks", 10, { shared: true }),
  C("Weekly", "Dust", "Living room", 1, "weeks", 10),
  C("Monthly", "Fridge cleanout", "Kitchen", 1, "months", 15, { shared: true }),
  C("Monthly", "Microwave + oven", "Kitchen", 1, "months", 20, { shared: true }),
  C("Monthly", "Baseboards", "Living room", 1, "months", 20),
  C("Monthly", "Wash Hank's bed and toys", "Hank", 1, "months", 10, { hank: true }),
  C("Monthly", "Vacuum the couch", "Living room", 1, "months", 10),
  C("Monthly", "Mirrors + windows (inside)", "Bathroom", 1, "months", 15),
  C("Seasonal", "Windows", "Living room", 3, "months", 45),
  C("Seasonal", "Closet purge / donate", "Bedroom", 3, "months", 45),
  C("Seasonal", "Under the furniture", "Living room", 3, "months", 30),
  C("Seasonal", "Flip the mattress", "Bedroom", 3, "months", 10),
  C("Seasonal", "Dryer vent", "Entry / laundry", 3, "months", 20),
  {
    group: "Upkeep",
    name: "Change the furnace filter",
    category: "upkeep",
    room: null,
    every_n: 3,
    unit: "months",
    weekday: null,
    season: null,
    est_min: 5,
    assignee: "me",
    first: (t) => addDays(t, 7),
  },
  {
    group: "Upkeep",
    name: "Test smoke + CO detectors",
    category: "upkeep",
    room: null,
    every_n: 1,
    unit: "months",
    weekday: null,
    season: null,
    est_min: 5,
    assignee: "me",
    first: (t) => addDays(t, 3),
  },
  {
    group: "Upkeep",
    name: "Clean the gutters",
    category: "upkeep",
    room: null,
    every_n: 12,
    unit: "months",
    weekday: null,
    season: "fall",
    est_min: 60,
    assignee: "me",
    first: nextOn("10-15"),
  },
  {
    group: "Upkeep",
    name: "Shut off + drain outdoor faucets",
    category: "upkeep",
    room: null,
    every_n: 12,
    unit: "months",
    weekday: null,
    season: "before the freeze",
    est_min: 15,
    assignee: "me",
    first: nextOn("10-25"),
  },
  {
    group: "Upkeep",
    name: "Car oil change",
    category: "upkeep",
    room: null,
    every_n: 4,
    unit: "months",
    weekday: null,
    season: null,
    est_min: 45,
    assignee: "me",
    first: (t) => addDays(t, 30),
  },
];

/** Rows to insert for the chosen starters: weekly jobs spread over the week, first dates staggered. */
export function starterRows(chosen: Starter[], today: string, opts: { trashDay: number; roommate: string | null }) {
  const counters: Record<string, number> = {};
  const rows = chosen.map((s, idx) => {
    const k = (counters[s.group] = (counters[s.group] ?? -1) + 1);
    const weekday = s.name.startsWith("Trash") ? opts.trashDay : s.weekday;
    return {
      name: s.name,
      category: s.category,
      room: s.room,
      every_n: s.every_n,
      unit: s.unit,
      weekday,
      season: s.season,
      est_min: s.est_min,
      assignee: (opts.roommate && s.shared ? "rotate" : "me") as Assignee,
      active: true,
      sort: idx,
      _first: s.first(today, k),
    };
  });
  return spreadWeekdays(rows).map(({ _first, ...r }) => ({
    ...r,
    turn: "me" as const,
    next_due: r.unit === "weeks" && r.weekday !== null ? nextWeekday(today, r.weekday) : _first,
  }));
}
