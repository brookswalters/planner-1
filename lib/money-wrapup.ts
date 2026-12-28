// The monthly Money wrap-up: last month in one place (pure; runs on your device, never sent to Claude).
import { addMonths, datesInMonth, hasRange, monthOf, NOT_SPENDING, num, spendingByCategory, YEARLY_GOAL, yearlySetAside, type Budget, type Entry, type MoneyGoal, type Recurring, type Txn } from "./money";
import { findSubscriptions, type Merchant } from "./money-merchants";
import { isPrivateCharge } from "./sports";

const r2 = (n: number) => Math.round(n * 100) / 100;
const lastDay = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return `${ym}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
};

/** Spending (everything but transfers, payments and income) and income for a month. */
function flow(txns: Txn[], ym: string) {
  let spent = 0;
  let income = 0;
  for (const t of txns) {
    if (!t.posted_on.startsWith(ym)) continue;
    const a = num(t.amount);
    if (t.category === "Income") income += a;
    else if (!NOT_SPENDING.has(t.category)) spent -= a;
  }
  return { spent: r2(spent), income: r2(income) };
}

export type WrapUp = ReturnType<typeof wrapUp>;

/**
 * Everything for one month: spent vs income (and vs the month before and the 3 before that), budgets you
 * went over, top categories, biggest charges, new subscriptions and price changes, and the yearly set-aside.
 * Fantasy and sportsbook charges are left out of the lists (they still count in the totals).
 */
export function wrapUp(
  d: { txns: Txn[]; budgets: Budget[]; recurring: Recurring[]; goals: MoneyGoal[]; merchants: Merchant[] },
  ym: string,
  today: string,
) {
  const txns = d.txns.map((t) => ({ ...t, amount: num(t.amount) }));
  const end = lastDay(ym);
  const prevYm = addMonths(ym, -1);
  const cur = flow(txns, ym);
  const prev = flow(txns, prevYm);
  const before = [1, 2, 3].map((i) => flow(txns, addMonths(ym, -i)).spent).filter((v) => v > 0);
  const avg3 = before.length ? r2(before.reduce((a, b) => a + b, 0) / before.length) : null;

  const isSports = (t: Txn) => isPrivateCharge(t);
  const plain = txns.filter((t) => !isSports(t));

  // Budgets
  const spentBy = spendingByCategory(txns, ym);
  const budgets = d.budgets.map((b) => ({ category: b.category, budget: num(b.monthly), spent: r2(Math.max(0, spentBy.get(b.category) ?? 0)) }));
  const over = budgets.filter((b) => b.budget > 0 && b.spent > b.budget).map((b) => ({ ...b, over: r2(b.spent - b.budget) })).sort((a, b) => b.over - a.over);
  const budgeted = { budget: r2(budgets.reduce((s, b) => s + b.budget, 0)), spent: r2(budgets.reduce((s, b) => s + b.spent, 0)) };

  // Top categories, with the change from the month before
  const plainBy = spendingByCategory(plain, ym);
  const plainPrev = spendingByCategory(plain, prevYm);
  const top = [...plainBy.entries()]
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([category, spent]) => ({ category, spent: r2(spent), prev: r2(Math.max(0, plainPrev.get(category) ?? 0)) }));

  // Biggest single charges (not transfers, not sports)
  const biggest = plain
    .filter((t) => t.posted_on.startsWith(ym) && t.amount < 0 && !NOT_SPENDING.has(t.category))
    .sort((a, b) => a.amount - b.amount)
    .slice(0, 5);

  // Subscriptions as of the end of the month: new ones and price changes that showed up in it
  const upTo = plain.filter((t) => t.posted_on <= end);
  const subs = findSubscriptions(upTo, d.recurring.filter((r) => r.active), d.merchants, end < today ? end : today);
  const inMonth = (s: string) => s.startsWith(ym);
  const newSubs = subs.found.filter((f) => f.isNew && inMonth(f.last));
  const priceUps = [
    ...subs.found.filter((f) => f.previous != null && inMonth(f.last)).map((f) => ({ name: f.name, from: f.previous!, to: f.amount, on: f.last })),
    ...subs.changes.filter((c) => inMonth(c.on)).map((c) => ({ name: c.bill.name, from: Math.abs(num(c.bill.share ?? c.bill.amount)), to: c.charged, on: c.on })),
  ];

  // Yearly bills: what to set aside each month, what's next, and the savings goal for it
  const yearly = yearlySetAside(d.recurring, today);
  const goal = d.goals.find((g) => g.name === YEARLY_GOAL) ?? null;

  // Is the month all in? Rocket Money imports can lag.
  const latest = txns.reduce<string | null>((m, t) => (!m || t.posted_on > m ? t.posted_on : m), null);
  const complete = !!latest && latest >= end;

  return {
    month: ym,
    spent: cur.spent,
    income: cur.income,
    net: r2(cur.income - cur.spent),
    prevSpent: prev.spent,
    avg3,
    over,
    budgeted,
    budgetCount: budgets.length,
    top,
    biggest,
    newSubs,
    priceUps,
    yearly: { monthly: yearly.monthly, next: yearly.lines[0] ?? null, goal: goal ? { saved: num(goal.saved), target: goal.target == null ? null : num(goal.target) } : null },
    latest,
    complete,
    empty: !txns.some((t) => t.posted_on.startsWith(ym)),
  };
}

/** The month the wrap-up opens on: last month. */
export const wrapMonth = (today: string) => addMonths(monthOf(today), -1);

/** Today shows "your wrap-up is ready" in the first week of the month. */
export const wrapDue = (today: string) => Number(today.slice(8, 10)) <= 7;

// ---- Bills check: how the month's bills went, and what's due next month ----

const isBill = (k: string) => k === "bill" || k === "card";
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

export type BillLine = { name: string; due: string; amount: number; paidOn: string | null; daysLate: number };
export type NextBill = { name: string; due: string; low: number; high: number; autopay: boolean };

/**
 * For one month's bill and card payments: paid on time, paid late (and by how many days), missed (due and
 * not marked paid), and still coming (this month only). Then every bill due the month after, with the total
 * (a low–high range when some bills vary).
 */
export function billsCheck(entries: Entry[], recurring: Recurring[], ym: string, today: string) {
  const inMonth = entries.filter((e) => isBill(e.kind) && e.on_date.startsWith(ym));
  const line = (e: Entry): BillLine => ({
    name: e.name,
    due: e.on_date,
    amount: r2(Math.abs(num(e.amount)) || num(e.amount_high)),
    paidOn: e.cleared_on,
    daysLate: e.done && e.cleared_on && e.cleared_on > e.on_date ? daysBetween(e.on_date, e.cleared_on) : 0,
  });
  const lines = inMonth.map(line).sort((a, b) => a.due.localeCompare(b.due));
  const paid = inMonth.filter((e) => e.done).map(line);
  const onTime = paid.filter((l) => l.daysLate === 0);
  const late = paid.filter((l) => l.daysLate > 0).sort((a, b) => b.daysLate - a.daysLate);
  const missed = inMonth.filter((e) => !e.done && e.on_date < today).map(line).sort((a, b) => a.due.localeCompare(b.due));
  const coming = inMonth.filter((e) => !e.done && e.on_date >= today).map(line).sort((a, b) => a.due.localeCompare(b.due));

  const nextYm = addMonths(ym, 1);
  const next: NextBill[] = [];
  const byId = new Map(recurring.map((r) => [r.id, r]));
  for (const e of entries) {
    if (!isBill(e.kind) || !e.on_date.startsWith(nextYm) || e.done) continue;
    const r = e.recurring_id ? byId.get(e.recurring_id) : undefined;
    const varies = e.estimated && e.amount_high != null;
    const amt = Math.abs(num(e.amount));
    next.push({ name: e.name, due: e.on_date, low: r2(varies ? num(e.amount_low) : amt), high: r2(varies ? num(e.amount_high) : amt), autopay: !!r?.autopay });
  }
  for (const r of recurring) {
    if (!r.active || !isBill(r.kind)) continue;
    for (const d of datesInMonth(r, nextYm, `${nextYm}-01`)) {
      const dup = entries.some((e) => e.on_date === d && (e.recurring_id === r.id || e.name.toLowerCase() === r.name.toLowerCase()));
      if (dup) continue;
      const range = hasRange(r);
      const amt = Math.abs(num(r.share ?? r.amount));
      next.push({ name: r.name, due: d, low: r2(range ? num(r.amount_low ?? 0) : amt), high: r2(range ? num(r.amount_high) : amt), autopay: r.autopay });
    }
  }
  next.sort((a, b) => a.due.localeCompare(b.due) || a.name.localeCompare(b.name));
  return {
    month: ym,
    count: lines.length,
    onTime: onTime.length,
    late,
    missed,
    coming,
    paidTotal: r2(paid.reduce((s, l) => s + l.amount, 0)),
    nextMonth: nextYm,
    next,
    nextLow: r2(next.reduce((s, b) => s + b.low, 0)),
    nextHigh: r2(next.reduce((s, b) => s + b.high, 0)),
  };
}
