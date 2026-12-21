// Pets: the barking log (patterns, training plans and whether they help) and the stuff you get them
// (toys, treats, chews: how it went, how long it lasted, what to buy again, spending). Pure functions.
// Owner-only data; never sent to Claude.
import { merchantKey } from "./money-merchants";
import { NOT_SPENDING, num, type Txn } from "./money";

// ---- Barking ---------------------------------------------------------------------------------------

export type Bark = { id: string; pet_id: string; at: string; trigger: string; level: number | null; calm: boolean; note: string | null };
export type BarkPlan = { id: string; pet_id: string; name: string; started_on: string; ended_on: string | null; note: string | null };

/** The usual suspects; your own show up once you've used them. */
export const TRIGGERS = ["Doorbell / knock", "People walking by", "Other dogs", "Left alone", "Cars / trucks", "Noises outside", "Wants attention"];
export const LEVELS = [
  { v: 1, label: "A few barks" },
  { v: 2, label: "A while" },
  { v: 3, label: "Couldn't settle" },
];

/** Chicago date and hour of a timestamp. */
export function ctParts(at: string) {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
  const p = Object.fromEntries(f.formatToParts(new Date(at)).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

export const PARTS = [
  { id: "morning", label: "Morning", from: 5, to: 11 },
  { id: "midday", label: "Midday", from: 11, to: 15 },
  { id: "afternoon", label: "Afternoon", from: 15, to: 19 },
  { id: "evening", label: "Evening", from: 19, to: 23 },
  { id: "night", label: "Night", from: 23, to: 5 },
] as const;
export const partOf = (hour: number) => PARTS.find((p) => (p.from < p.to ? hour >= p.from && hour < p.to : hour >= p.from || hour < p.to))!.id;

const DAY = 864e5;
const shift = (d: string, n: number) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);
const r1 = (n: number) => Math.round(n * 10) / 10;

/** Triggers to offer: the starters, then any of your own, most used first. */
export function triggerChoices(barks: Bark[]) {
  const used = new Map<string, number>();
  for (const b of barks) used.set(b.trigger, (used.get(b.trigger) ?? 0) + 1);
  const own = [...used.entries()].filter(([t]) => !TRIGGERS.includes(t)).sort((a, b) => b[1] - a[1]).map(([t]) => t);
  return [...TRIGGERS, ...own];
}

/**
 * Patterns over the last `days`: barking episodes (calm wins counted apart) by trigger, part of day and
 * weekday, the top of each, and episodes per week for the last 8 weeks (oldest first).
 */
export function barkPatterns(barks: Bark[], today: string, days = 28) {
  const from = shift(today, -days + 1);
  const recent = barks.map((b) => ({ ...b, ...ctParts(b.at) })).filter((b) => b.day >= from && b.day <= today);
  const episodes = recent.filter((b) => !b.calm);
  const count = <K extends string>(key: (b: (typeof episodes)[number]) => K) => {
    const m = new Map<K, number>();
    for (const b of episodes) m.set(key(b), (m.get(key(b)) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const byTrigger = count((b) => b.trigger);
  const byPart = count((b) => partOf(b.hour));
  const WD = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const byWeekday = count((b) => WD[(new Date(b.day + "T12:00:00Z").getUTCDay() + 6) % 7]);
  const all = barks.map((b) => ({ ...b, ...ctParts(b.at) }));
  const weeks = Array.from({ length: 8 }, (_, i) => {
    const end = shift(today, -7 * (7 - i));
    const start = shift(end, -6);
    const inWeek = all.filter((b) => b.day >= start && b.day <= end);
    return { start, episodes: inWeek.filter((b) => !b.calm).length, wins: inWeek.filter((b) => b.calm).length };
  });
  const bad = episodes.filter((b) => (b.level ?? 0) >= 3).length;
  return { total: episodes.length, wins: recent.length - episodes.length, bad, byTrigger, byPart, byWeekday, weeks };
}

/** One line for the top of the card, e.g. "Mostly people walking by, in the evening". */
export function patternLine(p: ReturnType<typeof barkPatterns>) {
  if (p.total < 3) return null;
  const trig = p.byTrigger[0];
  const part = p.byPart[0];
  const share = (n: number) => Math.round((n / p.total) * 100);
  const bits: string[] = [];
  if (trig && share(trig[1]) >= 35) bits.push(`${trig[0].toLowerCase()} (${share(trig[1])}%)`);
  if (part && share(part[1]) >= 35) bits.push(`in the ${PARTS.find((x) => x.id === part[0])!.label.toLowerCase()}`);
  return bits.length ? `Mostly ${bits.join(", ")}` : null;
}

/**
 * Is a plan helping? Episodes a week in the 3 weeks before it started vs since (up to when it ended),
 * once it's run at least a week. Also the trigger-specific numbers when the plan names a trigger.
 */
export function planEffect(plan: BarkPlan, barks: Bark[], today: string) {
  const end = plan.ended_on && plan.ended_on < today ? plan.ended_on : today;
  const ranDays = Math.round((Date.parse(end) - Date.parse(plan.started_on)) / DAY) + 1;
  const all = barks.map((b) => ({ ...b, day: ctParts(b.at).day }));
  const beforeFrom = shift(plan.started_on, -21);
  const before = all.filter((b) => !b.calm && b.day >= beforeFrom && b.day < plan.started_on);
  const since = all.filter((b) => b.day >= plan.started_on && b.day <= end);
  const beforeWk = r1((before.length / 21) * 7);
  const sinceWk = ranDays > 0 ? r1((since.filter((b) => !b.calm).length / ranDays) * 7) : 0;
  const wins = since.filter((b) => b.calm).length;
  if (ranDays < 7 || !before.length) return { ranDays, beforeWk, sinceWk, wins, change: null as number | null };
  return { ranDays, beforeWk, sinceWk, wins, change: Math.round(((sinceWk - beforeWk) / beforeWk) * 100) };
}

// ---- Stuff (toys, treats, chews) -------------------------------------------------------------------

export type StuffKind = "toy" | "treat" | "chew" | "food" | "gear" | "other";
export type Verdict = "loved" | "ok" | "meh" | "destroyed";
export type Stuff = {
  id: string;
  pet_id: string;
  name: string;
  kind: StuffKind;
  got_on: string;
  cost: number | null;
  store: string | null;
  verdict: Verdict | null;
  gone_on: string | null;
  buy_again: boolean;
  note: string | null;
};
export const KINDS: { id: StuffKind; label: string; emoji: string }[] = [
  { id: "toy", label: "Toy", emoji: "🧸" },
  { id: "treat", label: "Treat", emoji: "🦴" },
  { id: "chew", label: "Chew", emoji: "🥩" },
  { id: "food", label: "Food", emoji: "🥣" },
  { id: "gear", label: "Gear", emoji: "🦮" },
  { id: "other", label: "Other", emoji: "📦" },
];
export const VERDICTS: { id: Verdict; label: string }[] = [
  { id: "loved", label: "Loved it" },
  { id: "ok", label: "OK" },
  { id: "meh", label: "Meh" },
  { id: "destroyed", label: "Destroyed it" },
];
/** Kinds the monthly toys-and-treats amount counts. */
export const BUDGET_KINDS = new Set<StuffKind>(["toy", "treat", "chew"]);

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

/** How many days something lasted (got → gone), or null while it's still around. */
export const lasted = (s: Stuff) => (s.gone_on ? Math.max(0, daysBetween(s.got_on, s.gone_on)) : null);

/** Spent on stuff in a month (YYYY-MM): toys/treats/chews (for the budget) and everything. */
export function stuffSpent(stuff: Stuff[], ym: string) {
  let budgeted = 0;
  let all = 0;
  for (const s of stuff) {
    if (!s.got_on.startsWith(ym) || s.cost == null) continue;
    all += num(s.cost);
    if (BUDGET_KINDS.has(s.kind)) budgeted += num(s.cost);
  }
  return { budgeted: Math.round(budgeted * 100) / 100, all: Math.round(all * 100) / 100 };
}

/**
 * The same item bought before, grouped by name: how many times, the average days it lasted, and the
 * last one. Used for "lasts about N days" and the buy-again heads-up.
 */
export function history(stuff: Stuff[]) {
  const by = new Map<string, Stuff[]>();
  for (const s of stuff) by.set(norm(s.name), [...(by.get(norm(s.name)) ?? []), s]);
  return [...by.values()].map((list) => {
    list.sort((a, b) => b.got_on.localeCompare(a.got_on));
    const lasts = list.map(lasted).filter((d): d is number => d != null);
    const avg = lasts.length ? Math.round(lasts.reduce((a, b) => a + b, 0) / lasts.length) : null;
    return { latest: list[0], times: list.length, avgDays: avg, spent: Math.round(list.reduce((a, s) => a + num(s.cost), 0) * 100) / 100 };
  });
}

/**
 * Buy-again items that are probably running out: the latest one is gone, or it's been about as long as
 * they usually last (90%). Ones with no history yet aren't due until marked gone.
 */
export function buyAgainDue(stuff: Stuff[], today: string) {
  return history(stuff)
    .filter((h) => h.latest.buy_again)
    .filter((h) => h.latest.gone_on != null || (h.avgDays != null && daysBetween(h.latest.got_on, today) >= Math.floor(h.avgDays * 0.9)))
    .map((h) => ({ ...h, why: h.latest.gone_on ? "Ran out" : `Usually lasts about ${h.avgDays} days` }));
}

/** Toys that hold up best (longest average life with at least one finished), and the ones that don't. */
export function toyLongevity(stuff: Stuff[]) {
  const toys = history(stuff.filter((s) => s.kind === "toy" || s.kind === "chew")).filter((h) => h.avgDays != null);
  toys.sort((a, b) => b.avgDays! - a.avgDays!);
  return toys;
}

// ---- Spending from Money ---------------------------------------------------------------------------

const PET_STORES = /\b(chewy|petco|petsmart|barkbox|bark box|pet supplies plus|petland|pet supermarket|tractor supply|rover|wag)\b/;

/** Pet charges in your Money transactions: the pet's category, or a pet store. */
export function petCharges(txns: Txn[], category: string | null) {
  const cat = category?.trim().toLowerCase();
  return txns.filter((t) => num(t.amount) < 0 && !NOT_SPENDING.has(t.category) && ((cat && t.category.trim().toLowerCase() === cat) || PET_STORES.test(merchantKey(t.description))));
}

/** Pet spending from Money: this month, this year, and by month for the last 6 months (oldest first). */
export function petSpending(txns: Txn[], category: string | null, today: string) {
  const list = petCharges(txns, category);
  const ym = today.slice(0, 7);
  const sum = (xs: Txn[]) => Math.round(xs.reduce((a, t) => a - num(t.amount), 0) * 100) / 100;
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5)) - 1 - (5 - i), 1)).toISOString().slice(0, 7);
    return { month: d, spent: sum(list.filter((t) => t.posted_on.startsWith(d))) };
  });
  return { month: sum(list.filter((t) => t.posted_on.startsWith(ym))), year: sum(list.filter((t) => t.posted_on.startsWith(today.slice(0, 4)))), months, count: list.length };
}
