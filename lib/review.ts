// Weekly review: the numbers for one Monday–Sunday week. Pure functions, shared by the page and tests.
import { z } from "zod";
import { addDays, ctDateOf, weekDates, weekdayIndex } from "./time";

/** Numbers only. This is all Claude ever sees for the summary: no task titles, no goal names or notes. */
export const MetricsSchema = z.object({
  week_start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  days_in: z.number().int().min(1).max(7), // days of the week counted so far
  tasks_planned: z.number().int().min(0).max(10000),
  tasks_done: z.number().int().min(0).max(10000),
  work_done: z.number().int().min(0).max(10000),
  days_planned: z.number().int().min(0).max(7),
  streak: z.number().int().min(0).max(10000),
  top3_set: z.number().int().min(0).max(21),
  top3_done: z.number().int().min(0).max(21),
  goal_days: z.number().int().min(0).max(1000),
  goal_days_kept: z.number().int().min(0).max(1000),
  money_saved: z.number().min(0).max(1_000_000).nullable(),
  memories: z.number().int().min(0).max(1000).nullable().optional(), // weeks saved before Memories have none
  // Home chores and upkeep (area "home"); weeks saved before Home have none.
  home_planned: z.number().int().min(0).max(10000).nullable().optional(),
  home_done: z.number().int().min(0).max(10000).nullable().optional(),
  // Money (null until Money is set up). Shown on the page only: never put in the prompt.
  bills_due: z.number().int().min(0).max(1000).nullable().optional(),
  bills_on_time: z.number().int().min(0).max(1000).nullable().optional(),
  debt_paid: z.number().min(0).max(10_000_000).nullable().optional(),
  // Video game minutes this week. Just a number on the page, no judgment: never put in the prompt.
  play_minutes: z.number().int().min(0).max(10080).nullable().optional(),
  // Days with a journal entry. The count only: what was written never leaves the journal.
  journal_days: z.number().int().min(0).max(7).nullable().optional(),
});
/** The metrics Claude may see: everything except the Money numbers and time played. */
export function withoutMoney(m: ReviewMetrics): ReviewMetrics {
  const { bills_due: _a, bills_on_time: _b, debt_paid: _c, play_minutes: _d, ...rest } = m;
  void _a;
  void _b;
  void _c;
  void _d;
  return rest;
}
export type ReviewMetrics = z.infer<typeof MetricsSchema>;

export type ReviewTask = {
  id: string;
  status: string;
  area: string;
  plan_date: string | null;
  completed_at: string | null;
  /** Planned in this week but since rolled (or slid) out of it: still counts as planned. */
  missed?: boolean;
};

/** Rollover moves an unfinished task forward one day per run, so a task rolled N times last sat N days back.
 *  True when that puts its original day inside the week (and it's not finished inside the week). */
export function rolledOutOf(t: { plan_date: string | null; rollover_count: number | null }, weekStart: string): boolean {
  if (!t.plan_date || !t.rollover_count) return false;
  const weekEnd = addDays(weekStart, 6);
  if (t.plan_date <= weekEnd) return false;
  const from = addDays(t.plan_date, -t.rollover_count);
  return from <= weekEnd && from >= addDays(weekStart, -60);
}
export type ReviewDay = { plan_date: string; top3: string[] | null; shutdown_done: boolean | null };
export type ReviewGoal = { id: string; started_on: string; money_per_day: number | null; archived?: boolean };
export type ReviewCheckin = { goal_id: string; day: string; kept: boolean };
export type Priority = { text: string; done: boolean };

/** Monday of the week that holds `date`. */
export const mondayOf = (date: string) => weekDates(date)[0];

/** Which week the review opens on: this week from Friday on, otherwise last week. */
export function weekToReview(today: string): string {
  const monday = mondayOf(today);
  return weekdayIndex(today) >= 4 ? monday : addDays(monday, -7);
}

/** A day counts as planned when a Top 3 was set or the day was shut down. */
export function isPlanned(d: ReviewDay) {
  return (d.top3?.length ?? 0) > 0 || !!d.shutdown_done;
}

/** Consecutive planned days ending today (or yesterday, if today isn't planned yet). */
export function planStreak(plannedDays: ReviewDay[], today: string) {
  const planned = new Set(plannedDays.filter(isPlanned).map((d) => d.plan_date));
  let day = planned.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (planned.has(day)) {
    n++;
    day = addDays(day, -1);
  }
  return n;
}

export function computeMetrics(args: {
  weekStart: string;
  today: string;
  tasks: ReviewTask[];
  dayPlans: ReviewDay[];
  goals: ReviewGoal[];
  checkins: ReviewCheckin[];
  memories?: number | null; // memories logged with a date in this week
  home?: boolean; // false until Home is set up
  playMinutes?: number | null; // video game minutes this week (null before Play)
  journalDays?: number | null; // days journaled this week (null before Personal)
  money?: { bills_due: number; bills_on_time: number; debt_paid: number } | null; // null until Money is set up
}): ReviewMetrics {
  const { weekStart, today, tasks, dayPlans, goals, checkins } = args;
  const weekEnd = addDays(weekStart, 6);
  const last = today < weekEnd ? today : weekEnd; // count only days that have happened
  const inWeek = (d: string | null) => !!d && d >= weekStart && d <= weekEnd;
  const days = weekDates(weekStart).filter((d) => d <= last);

  const doneInWeek = tasks.filter((t) => t.status === "done" && t.completed_at && inWeek(ctDateOf(t.completed_at)));
  const planned = new Set(tasks.filter((t) => t.status !== "dropped" && (inWeek(t.plan_date) || t.missed)).map((t) => t.id));
  for (const t of doneInWeek) planned.add(t.id);
  const homePlanned = [...planned].filter((id) => tasks.find((t) => t.id === id)?.area === "home").length;

  const weekPlans = dayPlans.filter((d) => inWeek(d.plan_date) && d.plan_date <= last);
  const byId = new Map(tasks.map((t) => [t.id, t]));
  let top3_set = 0;
  let top3_done = 0;
  for (const d of weekPlans) {
    for (const id of d.top3 ?? []) {
      top3_set++;
      if (byId.get(id)?.status === "done") top3_done++;
    }
  }

  // Goal days: each day of the week a goal was running. A day is kept unless it was checked in as a slip.
  let goal_days = 0;
  let goal_days_kept = 0;
  let money = 0;
  let anyMoney = false;
  for (const g of goals) {
    const mine = checkins.filter((c) => c.goal_id === g.id);
    const slips = new Set(mine.filter((c) => !c.kept).map((c) => c.day));
    const keptToday = mine.some((c) => c.day === today && c.kept);
    for (const d of days) {
      if (d < g.started_on) continue;
      if (d === today && !keptToday) continue; // today counts once it's checked in
      goal_days++;
      if (!slips.has(d)) {
        goal_days_kept++;
        if (g.money_per_day) {
          anyMoney = true;
          money += Number(g.money_per_day);
        }
      }
    }
  }

  return {
    week_start: weekStart,
    days_in: Math.max(1, days.length),
    tasks_planned: planned.size,
    tasks_done: doneInWeek.length,
    work_done: doneInWeek.filter((t) => t.area === "work").length,
    days_planned: weekPlans.filter(isPlanned).length,
    streak: planStreak(dayPlans, last),
    top3_set,
    top3_done,
    goal_days,
    goal_days_kept,
    money_saved: anyMoney ? Math.round(money * 100) / 100 : null,
    memories: args.memories ?? null,
    home_planned: args.home === false ? null : homePlanned,
    home_done: args.home === false ? null : doneInWeek.filter((t) => t.area === "home").length,
    play_minutes: args.playMinutes ?? null,
    journal_days: args.journalDays ?? null,
    bills_due: args.money?.bills_due ?? null,
    bills_on_time: args.money?.bills_on_time ?? null,
    debt_paid: args.money?.debt_paid ?? null,
  };
}

export const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 100) : null);

/** Keep up to 3 non-empty priorities. */
export function cleanPriorities(raw: unknown): Priority[] {
  if (!Array.isArray(raw)) return [];
  const out: Priority[] = [];
  for (const r of raw) {
    const text = typeof r === "string" ? r : typeof r?.text === "string" ? r.text : "";
    const t = text.trim().slice(0, 140);
    if (t) out.push({ text: t, done: typeof r === "object" && r?.done === true });
    if (out.length === 3) break;
  }
  return out;
}

/** The plain-text facts handed to Claude. Numbers only. */
export function metricsForPrompt(full: ReviewMetrics) {
  const m = withoutMoney(full);
  const lines = [
    `Week of ${m.week_start} (${m.days_in} of 7 days so far)`,
    `Tasks done: ${m.tasks_done} of ${m.tasks_planned} planned (${m.work_done} were work)`,
    `Days planned: ${m.days_planned} of ${m.days_in}; current planning streak: ${m.streak} days`,
    `Top 3 hit: ${m.top3_done} of ${m.top3_set} picked`,
  ];
  if (m.goal_days > 0) lines.push(`Goal days kept: ${m.goal_days_kept} of ${m.goal_days}`);
  if (m.money_saved !== null) lines.push(`Money not spent thanks to goals: $${m.money_saved.toFixed(0)}`);
  if (m.home_planned) lines.push(`Home chores and upkeep done: ${m.home_done ?? 0} of ${m.home_planned}`);
  if (m.memories != null) lines.push(`Memories logged (games, trips, nights out): ${m.memories}`);
  if (m.journal_days != null) lines.push(`Days journaled: ${m.journal_days} of ${m.days_in}`);
  return lines.join("\n");
}
