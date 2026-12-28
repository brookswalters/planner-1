// The monthly Money wrap-up: last month in one place (pure; runs on your device, never sent to Claude).
import { addDaysISO, addMonths, datesInMonth, hasRange, monthOf, NOT_SPENDING, num, spendingByCategory, YEARLY_GOAL, yearlySetAside, type Budget, type Entry, type MoneyGoal, type Recurring, type Txn } from "./money";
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

// ---- Paychecks: did each one cover the bills due before the next? ----

export type PaycheckLine = { date: string; name: string; amount: number; landed: boolean; out: number; savings: number; left: number; bills: number; unpaid: number; end: string };

const isOut = (e: Entry) => isBill(e.kind) || (e.kind === "oneoff" && num(e.amount) < 0);

/**
 * One month's paychecks (money in on the same day counts as one), each with the bills, card payments and
 * one-offs due from that day to the day before the next one (the last runs to the month's end), what went
 * to savings, and what was left. What's due before the first paycheck comes out of checking.
 */
export function paycheckCheck(entries: Entry[], ym: string, today: string) {
  const month = entries.filter((e) => e.on_date.startsWith(ym));
  const pays: PaycheckLine[] = [];
  for (const e of month.filter((x) => x.kind === "income" && num(x.amount) > 0).sort((a, b) => a.on_date.localeCompare(b.on_date))) {
    const same = pays.find((p) => p.date === e.on_date);
    if (same) {
      same.amount = r2(same.amount + num(e.amount));
      same.landed = same.landed && e.done;
      same.name = `${same.name} + ${e.name}`;
    } else pays.push({ date: e.on_date, name: e.name, amount: r2(num(e.amount)), landed: e.done, out: 0, savings: 0, left: 0, bills: 0, unpaid: 0, end: lastDay(ym) });
  }
  pays.forEach((p, i) => {
    if (pays[i + 1]) p.end = addDaysISO(pays[i + 1].date, -1);
  });
  let leadOut = 0;
  let leadCount = 0;
  for (const e of month) {
    const out = isOut(e);
    if (!out && e.kind !== "savings") continue;
    const amt = Math.abs(num(e.amount)) || num(e.amount_high);
    const p = [...pays].reverse().find((x) => x.date <= e.on_date);
    if (!p) {
      if (out) {
        leadOut += amt;
        leadCount++;
      }
      continue;
    }
    if (e.kind === "savings") p.savings = r2(p.savings + amt);
    else {
      p.out = r2(p.out + amt);
      p.bills++;
      if (!e.done && e.on_date < today) p.unpaid++;
    }
  }
  for (const p of pays) p.left = r2(p.amount - p.out - p.savings);
  return {
    month: ym,
    paychecks: pays,
    came: r2(pays.reduce((s, p) => s + p.amount, 0)),
    short: pays.filter((p) => p.left < 0).length,
    leadIn: { count: leadCount, out: r2(leadOut) },
  };
}

// ---- For next month: a short list of things worth changing ----

export type NextUp =
  | { kind: "budget"; category: string; budget: number; spent: number; prevSpent: number; suggest: number }
  | { kind: "bill"; name: string; from: number; to: number }
  | { kind: "category"; category: string; spent: number; avg: number }
  | { kind: "autopay"; name: string; late: boolean }
  | { kind: "paycheck"; short: number; worst: PaycheckLine };

/**
 * What to change for next month, from this month's numbers:
 * budgets over two months running (with a budget that fits), bills that cost more than the month before,
 * spending categories well above their 3-month average, late or missed bills without autopay, and a
 * paycheck that didn't cover its bills. Private charges stay out of the category list.
 */
export function nextMonthList(
  d: { txns: Txn[]; budgets: Budget[]; recurring: Recurring[]; entries: Entry[] },
  ym: string,
  today: string,
): NextUp[] {
  const out: NextUp[] = [];
  const prevYm = addMonths(ym, -1);
  const txns = d.txns.map((t) => ({ ...t, amount: num(t.amount) }));
  const hasTxns = txns.some((t) => t.posted_on.startsWith(ym));

  // Budgets over two months running
  const overTwice = new Set<string>();
  if (hasTxns) {
    const now = spendingByCategory(txns, ym);
    const before = spendingByCategory(txns, prevYm);
    for (const b of d.budgets) {
      const budget = num(b.monthly);
      const spent = r2(Math.max(0, now.get(b.category) ?? 0));
      const prevSpent = r2(Math.max(0, before.get(b.category) ?? 0));
      if (budget > 0 && spent > budget && prevSpent > budget) {
        overTwice.add(b.category);
        out.push({ kind: "budget", category: b.category, budget, spent, prevSpent, suggest: Math.ceil((spent + prevSpent) / 2 / 10) * 10 });
      }
    }
  }

  // Bills that cost more than last month (same bill, both months)
  const billAmt = (e: Entry) => Math.abs(num(e.amount));
  for (const e of d.entries) {
    if (!isBill(e.kind) || !e.recurring_id || !e.on_date.startsWith(ym) || e.estimated) continue;
    const prev = d.entries.find((p) => p.recurring_id === e.recurring_id && p.on_date.startsWith(prevYm) && !p.estimated);
    if (!prev) continue;
    const from = billAmt(prev);
    const to = billAmt(e);
    if (to - from >= 1 && to > from * 1.03 && !out.some((x) => x.kind === "bill" && x.name === e.name)) out.push({ kind: "bill", name: e.name, from: r2(from), to: r2(to) });
  }

  // Categories well above their 3-month average (no budget flag already, private charges left out)
  if (hasTxns) {
    const plain = txns.filter((t) => !isPrivateCharge(t));
    const now = spendingByCategory(plain, ym);
    const prior = [1, 2, 3].map((i) => spendingByCategory(plain, addMonths(ym, -i)));
    const months = prior.filter((m) => [...m.values()].some((v) => v > 0)).length;
    if (months >= 2) {
      [...now.entries()]
        .filter(([c]) => !overTwice.has(c))
        .map(([category, spent]) => ({ category, spent: r2(spent), avg: r2(prior.reduce((s, m) => s + Math.max(0, m.get(category) ?? 0), 0) / months) }))
        .filter((c) => c.spent - c.avg >= 50 && c.spent >= c.avg * 1.3)
        .sort((a, b) => b.spent - b.avg - (a.spent - a.avg))
        .slice(0, 3)
        .forEach((c) => out.push({ kind: "category", ...c }));
    }
  }

  // Late or missed bills that aren't on autopay
  const bc = billsCheck(d.entries, d.recurring, ym, today);
  const byId = new Map(d.recurring.map((r) => [r.id, r]));
  const seen = new Set<string>();
  for (const [late, lines] of [[false, bc.missed], [true, bc.late]] as const) {
    for (const l of lines) {
      const e = d.entries.find((x) => isBill(x.kind) && x.name === l.name && x.on_date === l.due);
      const r = e?.recurring_id ? byId.get(e.recurring_id) : undefined;
      if (!r || r.autopay || seen.has(r.id)) continue;
      seen.add(r.id);
      out.push({ kind: "autopay", name: r.name, late });
    }
  }

  // A paycheck that didn't cover its bills
  const pc = paycheckCheck(d.entries, ym, today);
  const worst = [...pc.paychecks].sort((a, b) => a.left - b.left)[0];
  if (pc.short && worst) out.push({ kind: "paycheck", short: pc.short, worst });
  return out;
}
