// New-year reset (pure): what's worth a look before a fresh year. Worked out on your device; never sent to Claude.
// Goals are left out on purpose (they only show on the Goals screen).
import { hitRate, type Habit, type HabitCheck } from "./habits";
import { addMonths, monthOf, NOT_SPENDING, num, type Budget, type Recurring, type Txn } from "./money";
import { isPrivateCharge } from "./sports";
import { addDays, ctDateOf } from "./time";

/** The year you're resetting for: next year from Dec 1, otherwise this year. */
export const resetYear = (today: string) => (today.slice(5, 7) === "12" ? +today.slice(0, 4) + 1 : +today.slice(0, 4));
/** Today offers the reset from Dec 26 to Jan 14. */
export const resetDue = (today: string) => (today.slice(5, 7) === "12" && +today.slice(8) >= 26) || (today.slice(5, 7) === "01" && +today.slice(8) <= 14);

export type ResetTask = {
  id: string;
  title: string;
  area: string;
  status: string;
  plan_date: string | null;
  created_at: string | null;
  rollover_count: number | null;
  project_id?: string | null;
  // Set when another part of the app made the task (pets, meds, upkeep, meals...): those come back on their own.
  [link: string]: unknown;
};

const MADE_BY = ["pet_med_id", "pet_task", "upkeep_id", "meal_id", "health_med_id", "health_task", "car_item_id", "car_task", "gym_routine_id", "money_entry_id", "skill_step_id", "trip_item_id", "house_step_id"];
const yours = (t: ResetTask) => MADE_BY.every((k) => t[k] == null);
const open = (t: ResetTask) => t.status === "todo" || t.status === "doing";

/** Planned tasks that keep slipping (moved 3+ times) or have hung around 60+ days. Oldest first. */
export function staleTasks(tasks: ResetTask[], today: string) {
  const old = addDays(today, -60);
  return tasks
    .filter((t) => open(t) && t.plan_date && yours(t) && ((t.rollover_count ?? 0) >= 3 || (!!t.created_at && ctDateOf(t.created_at) <= old)))
    .sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? ""));
}

/** Someday tasks parked 90+ days ago. Oldest first. */
export function oldSomeday(tasks: ResetTask[], today: string) {
  const old = addDays(today, -90);
  return tasks.filter((t) => open(t) && !t.plan_date && yours(t) && !!t.created_at && ctDateOf(t.created_at) <= old).sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? ""));
}

export type ResetProject = { id: string; name: string; active: boolean; notion_page_id: string | null };

/** Active projects with nothing left open. Notion-linked ones are archived in Notion (a sync would undo it here). */
export function idleProjects(projects: ResetProject[], tasks: ResetTask[]) {
  const busy = new Set(tasks.filter(open).map((t) => t.project_id).filter(Boolean));
  const idle = projects.filter((p) => p.active && !busy.has(p.id)).sort((a, b) => a.name.localeCompare(b.name));
  return { here: idle.filter((p) => !p.notion_page_id), notion: idle.filter((p) => p.notion_page_id) };
}

/** Bills and subscriptions with what each costs a year, biggest first. */
export function yearlyCosts(recurring: Recurring[]) {
  const times = { monthly: 12, biweekly: 26, yearly: 1 } as const;
  return recurring
    .filter((r) => r.active && num(r.amount) < 0 && (r.kind === "bill" || r.kind === "card") && !isPrivateCharge({ description: r.name, category: r.category ?? "", account: null }))
    .map((r) => ({ bill: r, perYear: Math.round(Math.abs(num(r.share ?? r.amount)) * times[r.freq] * 100) / 100 }))
    .sort((a, b) => b.perYear - a.perYear);
}

/**
 * Budget ideas: each category's average a month over the last 12 full months (rounded up to $5), next to the
 * budget you have now. Categories averaging under $10 a month are left out unless you budget them already.
 */
export function budgetIdeas(txns: Txn[], budgets: Budget[], today: string) {
  const end = addMonths(monthOf(today), -1); // last full month
  const start = addMonths(end, -11);
  const spent = new Map<string, number>();
  const months = new Set<string>();
  for (const t of txns) {
    const m = t.posted_on.slice(0, 7);
    if (m < start || m > end) continue;
    months.add(m);
    if (NOT_SPENDING.has(t.category) || isPrivateCharge(t)) continue;
    spent.set(t.category, (spent.get(t.category) ?? 0) - num(t.amount));
  }
  const n = Math.max(1, months.size);
  const now = new Map(budgets.map((b) => [b.category, num(b.monthly)]));
  const cats = new Set([...spent.keys(), ...now.keys()]);
  return [...cats]
    .map((category) => {
      const avg = Math.max(0, (spent.get(category) ?? 0) / n);
      return { category, avg: Math.round(avg), suggest: Math.ceil(avg / 5) * 5, current: now.get(category) ?? null };
    })
    .filter((x) => x.avg >= 10 || x.current != null)
    .sort((a, b) => b.avg - a.avg);
}

/** Each active habit's hit rate over the last 90 days, weakest first, so the ones to rethink are on top. */
export function habitReview(habits: Habit[], checks: HabitCheck[], today: string) {
  const from = addDays(today, -89);
  return habits
    .filter((h) => h.active)
    .map((h) => {
      const r = hitRate(h, checks, from, today);
      return { habit: h, hit: r.hit, due: r.due, pct: r.due ? Math.round((r.hit / r.due) * 100) : null };
    })
    .sort((a, b) => (a.pct ?? 101) - (b.pct ?? 101));
}
