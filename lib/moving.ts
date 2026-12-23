// Moving plan (pure): the starter checklist that counts back from move day, the change-of-address list,
// packing by room and the budget. Nothing here is sent to Claude.

import { addDays, daysBetween } from "@/lib/time";

export type Move = {
  id: string;
  scope: string;
  created_by: string | null;
  name: string;
  move_on: string;
  listing_id: string | null;
  done: boolean;
  created_at: string;
};

export type MoveKind = "step" | "address" | "pack" | "cost";

export type MoveItem = {
  id: string;
  move_id: string;
  kind: MoveKind;
  title: string;
  days_before: number | null;
  who: string | null;
  amount: number | null;
  note: string | null;
  done: boolean;
  done_by: string | null;
  sort: number;
  created_at: string;
};

/** The starter checklist: [days before move day (negative = after), step]. */
export const STEPS: [number, string][] = [
  [60, "Give notice to your current landlord (check the lease for how much)"],
  [45, "Get quotes and book movers or a truck"],
  [30, "Get renter's insurance for the new place"],
  [30, "Schedule internet install for move day"],
  [21, "Set up electric and gas at the new place, starting move day"],
  [21, "Start packing what you don't use day to day"],
  [21, "Sell, donate or toss what you won't move"],
  [14, "Schedule shutoff at the old place for the day after you move"],
  [14, "Forward your mail"],
  [14, "Reserve the elevator or truck parking, if the buildings need it"],
  [10, "Check the new place's pet rules; tell the vet your new address"],
  [7, "Pack everything but the essentials; label boxes by room"],
  [7, "Confirm the movers or truck pickup time"],
  [3, "Pack a first-night box: sheets, towels, chargers, meds, toiletries, pet food"],
  [2, "Clean out and defrost the fridge and freezer"],
  [1, "Confirm when you get the keys and the walkthrough time"],
  [0, "Photos and video of the old place empty (for your deposit)"],
  [0, "Walk through the new place; photos of anything damaged"],
  [-3, "Unpack the kitchen and bedroom"],
  [-7, "Return the old keys and give your forwarding address for the deposit"],
  [-14, "Update your address on your driver's license (check your state's deadline)"],
  [-14, "Update your car registration and insurance address"],
  [-30, "Follow up on your security deposit"],
];

/** Places that need your new address. */
export const ADDRESSES = [
  "Mail forwarding",
  "Bank",
  "Credit cards",
  "Work and payroll",
  "Car insurance",
  "Renter's insurance",
  "Health insurance",
  "Doctor, dentist and pharmacy",
  "Vet",
  "Phone carrier",
  "Subscriptions and deliveries",
  "Online shopping addresses",
  "Driver's license",
  "Car registration",
  "Voter registration",
];

export const ROOMS = ["Kitchen", "Bedroom", "Living room", "Bathroom", "Closets", "Storage"];

/** Budget lines to fill in. */
export const COSTS = ["Movers or truck", "Boxes and supplies", "Security deposit", "First month's rent", "Pet deposit or fee", "Overlap rent", "Cleaning"];

const n = (v: number | null | undefined) => (v == null || !Number.isFinite(Number(v)) ? 0 : Number(v));

/** Rows to insert for a new move: the checklist, addresses, rooms (yours first) and the budget. */
export function starterItems(
  moveId: string,
  opts: { rooms?: string[]; deposit?: number | null; firstMonth?: number | null; petFee?: number | null } = {},
) {
  const rooms = [...new Set([...(opts.rooms ?? []).map((r) => r.trim()).filter(Boolean), ...ROOMS])].slice(0, 20);
  const amountFor = (c: string) =>
    c === "Security deposit" ? (opts.deposit ?? null) : c === "First month's rent" ? (opts.firstMonth ?? null) : c === "Pet deposit or fee" ? (opts.petFee ?? null) : null;
  // Every row has the same keys: a multi-row insert needs that.
  const row = (kind: MoveKind, title: string, sort: number, days_before: number | null, amount: number | null) => ({
    move_id: moveId,
    kind,
    title,
    days_before,
    amount,
    sort,
  });
  return [
    ...STEPS.map(([d, t], i) => row("step", t, i, d, null)),
    ...ADDRESSES.map((t, i) => row("address", t, i, null, null)),
    ...rooms.map((t, i) => row("pack", t, i, null, null)),
    ...COSTS.map((t, i) => row("cost", t, i, null, amountFor(t))),
  ];
}

/** When a step is due. */
export const dueOn = (move: Pick<Move, "move_on">, it: Pick<MoveItem, "days_before">) => addDays(move.move_on, -(it.days_before ?? 0));

/** Days before move day for a picked date. */
export const daysBeforeFor = (move: Pick<Move, "move_on">, date: string) => daysBetween(date, move.move_on);

export type StepGroup = { id: "late" | "week" | "soon" | "later" | "after" | "done"; label: string; items: (MoveItem & { due: string })[] };

/** Steps grouped for the page: overdue, this week, by move day, after the move, then done. */
export function groupSteps(move: Move, items: MoveItem[], today: string): StepGroup[] {
  const steps = items
    .filter((i) => i.kind === "step")
    .map((i) => ({ ...i, due: dueOn(move, i) }))
    .sort((a, b) => a.due.localeCompare(b.due) || a.sort - b.sort);
  const weekEnd = addDays(today, 7);
  const g: Record<StepGroup["id"], StepGroup["items"]> = { late: [], week: [], soon: [], later: [], after: [], done: [] };
  for (const s of steps) {
    if (s.done) g.done.push(s);
    else if (s.due < today) g.late.push(s);
    else if (s.due <= weekEnd) g.week.push(s);
    else if (s.due <= move.move_on) g.soon.push(s);
    else g.after.push(s);
  }
  const labels: Record<StepGroup["id"], string> = {
    late: "Overdue",
    week: "This week",
    soon: "Before move day",
    later: "",
    after: "After the move",
    done: "Done",
  };
  return (Object.keys(g) as StepGroup["id"][]).filter((k) => g[k].length).map((k) => ({ id: k, label: labels[k], items: g[k] }));
}

/** Countdown and progress for the header and Today. */
export function moveProgress(move: Move, items: MoveItem[], today: string) {
  const count = (k: MoveKind) => {
    const list = items.filter((i) => i.kind === k);
    return { done: list.filter((i) => i.done).length, total: list.length };
  };
  const costs = items.filter((i) => i.kind === "cost");
  const days = daysBetween(today, move.move_on);
  return {
    days,
    steps: count("step"),
    addresses: count("address"),
    packed: count("pack"),
    budget: Math.round(costs.reduce((s, c) => s + n(c.amount), 0) * 100) / 100,
    paid: Math.round(costs.filter((c) => c.done).reduce((s, c) => s + n(c.amount), 0) * 100) / 100,
  };
}

/** Steps for Today: overdue or due in the next 7 days, not done, for you or either of you. */
export function todaySteps(move: Move, items: MoveItem[], today: string, userId: string) {
  const weekEnd = addDays(today, 7);
  return items
    .filter((i) => i.kind === "step" && !i.done && (!i.who || i.who === userId))
    .map((i) => ({ ...i, due: dueOn(move, i) }))
    .filter((i) => i.due <= weekEnd)
    .sort((a, b) => a.due.localeCompare(b.due) || a.sort - b.sort);
}

/** The move to show: the next one not done (the soonest), else none. */
export const currentMove = (moves: Move[]) => moves.filter((m) => !m.done).sort((a, b) => a.move_on.localeCompare(b.move_on))[0] ?? null;

/** "in 12 days", "tomorrow", "today", "3 days ago" */
export function countdown(days: number) {
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days === -1) return "yesterday";
  return days > 0 ? `in ${days} days` : `${-days} days ago`;
}
