// Monthly recap (pure): one month's numbers from rows the page loads. Nothing leaves the device.
import { bestStreak, hitRate, type Habit, type HabitCheck } from "@/lib/habits";
import type { Txn } from "@/lib/money";
import { sportsCharges } from "@/lib/sports";


export type RecapSrc = {
  tasksDone: { area: string; completed_at: string }[];
  plans: { plan_date: string; top3: string[] | null; shutdown_done: boolean }[];
  topDone: number; // Top 3 picks finished
  habits: Habit[];
  checks: HabitCheck[];
  workouts: { day: string; minutes: number | null }[];
  focus: { area: string; minutes: number }[];
  memories: { title: string; happened_on: string; kind: string }[];
  trips: { destination: string; start_on: string | null; end_on: string | null }[];
  media: { title: string; kind: string; watched_on: string | null; status: string }[];
  games: { played_on: string; solved: boolean | null }[];
  journalDays: number;
  wins: number;
  txns: { amount: number; category: string | null; description?: string }[];
  checkins: { mood: number | null; energy: number | null }[];
  sleep: { sleep_min: number | null }[];
};

export const monthRange = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, "0")}`, days: last };
};

const isSports = (t: RecapSrc["txns"][number]) =>
  sportsCharges([{ posted_on: "", account: null, amount: t.amount, description: t.description ?? "", category: t.category ?? "" } satisfies Txn]).length > 0;

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function recap(src: RecapSrc, ym: string, today: string) {
  const { from, to } = monthRange(ym);
  return recapRange(src, from, to, today);
}

/** The same numbers over any range of days (a month, or a whole year). */
export function recapRange(src: RecapSrc, from: string, to: string, today: string) {
  const end = to < today ? to : today;
  const byArea = new Map<string, number>();
  for (const t of src.tasksDone) byArea.set(t.area, (byArea.get(t.area) ?? 0) + 1);
  const picked = src.plans.reduce((n, p) => n + (p.top3?.length ?? 0), 0);

  const habits = src.habits
    .filter((h) => h.active || src.checks.some((c) => c.habit_id === h.id && c.day >= from && c.day <= end))
    .map((h) => {
      const r = hitRate(h, src.checks, from, end);
      return { name: h.name, emoji: h.emoji, hit: r.hit, due: r.due, best: bestStreak(h, src.checks, from, end) };
    })
    .filter((h) => h.due > 0);

  // Bank amounts: negative = out. Transfers and card payments aren't spending.
  const skip = /transfer|credit card payment|card payment/i;
  let moneyIn = 0;
  let moneyOut = 0;
  const cats = new Map<string, number>();
  for (const t of src.txns) {
    if (skip.test(t.category ?? "")) continue;
    if (t.amount > 0) moneyIn += t.amount;
    else {
      moneyOut += -t.amount;
      if (isSports(t)) continue; // counted in the total, never named in the list
      const c = t.category || "Other";
      cats.set(c, (cats.get(c) ?? 0) + -t.amount);
    }
  }
  const mood = avg(src.checkins.map((c) => c.mood).filter((x): x is number => x != null));
  const energy = avg(src.checkins.map((c) => c.energy).filter((x): x is number => x != null));
  const sleep = avg(src.sleep.map((s) => s.sleep_min).filter((x): x is number => !!x));
  const gymDays = new Set(src.workouts.map((w) => w.day)).size;

  return {
    tasks: { done: src.tasksDone.length, byArea: [...byArea.entries()].sort((a, b) => b[1] - a[1]) },
    top3: { picked, done: src.topDone, planned: src.plans.filter((p) => (p.top3?.length ?? 0) > 0).length, shutdowns: src.plans.filter((p) => p.shutdown_done).length },
    habits,
    gym: { days: gymDays, workouts: src.workouts.length, minutes: src.workouts.reduce((s, w) => s + (w.minutes ?? 0), 0) },
    focusMin: src.focus.reduce((s, f) => s + f.minutes, 0),
    memories: [...src.memories].sort((a, b) => a.happened_on.localeCompare(b.happened_on)),
    trips: src.trips,
    media: src.media.filter((m) => m.status === "done" && m.watched_on),
    games: { played: src.games.length, solved: src.games.filter((g) => g.solved).length, days: new Set(src.games.map((g) => g.played_on)).size },
    journalDays: src.journalDays,
    wins: src.wins,
    money: { in: Math.round(moneyIn), out: Math.round(moneyOut), top: [...cats.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c, v]) => [c, Math.round(v)] as const) },
    mood: mood == null ? null : Math.round(mood * 10) / 10,
    energy: energy == null ? null : Math.round(energy * 10) / 10,
    checkins: src.checkins.length,
    sleepHours: sleep == null ? null : Math.round((sleep / 60) * 10) / 10,
    daysIn: Math.max(0, Math.round((Date.parse(end) - Date.parse(from)) / 864e5) + 1),
    end,
  };
}
export type Recap = ReturnType<typeof recap>;
