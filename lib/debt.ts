// Debt payoff plan (pure): cards, plans and loans paid down month by month with interest. When one is paid
// off, its payment rolls onto the next. Private to you, never sent to Claude.

import { addMonths, isLiability, monthOf, num, planGroup, type Account, type Recurring } from "@/lib/money";

export type Strategy = "avalanche" | "snowball" | "as_is";
export const STRATEGIES: { id: Strategy; label: string; why: string }[] = [
  { id: "avalanche", label: "Highest interest first", why: "Pays the least interest." },
  { id: "snowball", label: "Smallest balance first", why: "Knocks out whole debts sooner." },
  { id: "as_is", label: "Just the payments", why: "What happens with no extra and no rollover." },
];

export type Debt = {
  id: string;
  name: string;
  kind: Account["kind"];
  balance: number;
  /** Yearly rate in percent; null when not filled in (counted as 0%). */
  apr: number | null;
  /** What you pay a month: from the bills that pay it, else an estimated card minimum. */
  payment: number;
  estimated: boolean;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/** A card minimum when there's no bill for it: 1% of the balance plus a month's interest, at least $25. */
export function minimumFor(balance: number, apr: number | null) {
  return r2(Math.min(balance, Math.max(25, balance * 0.01 + (balance * num(apr)) / 1200)));
}

/** Cards, plans and loans with a balance, with what you pay on each a month. */
export function debtList(accounts: Account[], recurring: Recurring[]): Debt[] {
  return accounts
    .filter((a) => !a.archived && isLiability(a.kind) && Math.abs(num(a.balance)) > 0)
    .map((a) => {
      const balance = r2(Math.abs(num(a.balance)));
      const { perMonth } = planGroup(recurring, a.id);
      const estimated = !(perMonth > 0);
      return { id: a.id, name: a.name, kind: a.kind, balance, apr: a.apr == null ? null : num(a.apr), payment: estimated ? minimumFor(balance, a.apr) : r2(perMonth), estimated };
    });
}

export type PayoffResult = {
  /** Months until everything is paid off; null if it never gets there (payments don't cover interest). */
  months: number | null;
  interest: number;
  /** Per debt: the month (YYYY-MM) it's paid off, in the order they finish. */
  order: { id: string; name: string; month: string | null; interest: number }[];
};

/** Month by month from `from` (YYYY-MM-DD): interest, then each payment, then extra (plus freed-up payments) on the target. */
export function simulate(debts: Debt[], extra: number, strategy: Strategy, from: string, cap = 600): PayoffResult {
  const ds = debts.map((d) => ({ ...d, bal: d.balance, paid: null as string | null, int: 0 }));
  const pick = () => {
    const open = ds.filter((d) => d.bal > 0.005);
    if (strategy === "avalanche") return open.sort((a, b) => num(b.apr) - num(a.apr) || a.bal - b.bal)[0];
    return open.sort((a, b) => a.bal - b.bal || num(b.apr) - num(a.apr))[0];
  };
  const pool = strategy === "as_is" ? 0 : Math.max(0, num(extra));
  let ym = monthOf(from);
  let months = 0;
  while (ds.some((d) => d.bal > 0.005)) {
    if (months >= cap) break;
    months++;
    let spare = pool;
    for (const d of ds) {
      if (d.bal <= 0.005) {
        // Its payment is free now: roll it onto the next one (not in "just the payments").
        if (strategy !== "as_is") spare += d.payment;
        continue;
      }
      const i = (d.bal * num(d.apr)) / 1200;
      d.int += i;
      d.bal += i;
      const pay = Math.min(d.bal, d.payment);
      d.bal -= pay;
      if (pay < d.payment && strategy !== "as_is") spare += d.payment - pay;
    }
    for (let t = pick(); t && spare > 0.005; t = pick()) {
      const pay = Math.min(t.bal, spare);
      t.bal -= pay;
      spare -= pay;
    }
    for (const d of ds) if (d.bal <= 0.005 && !d.paid) d.paid = ym;
    ym = addMonths(ym, 1);
  }
  const done = ds.every((d) => d.bal <= 0.005);
  return {
    months: done ? months : null,
    interest: r2(ds.reduce((s, d) => s + d.int, 0)),
    order: ds
      .map((d) => ({ id: d.id, name: d.name, month: d.paid, interest: r2(d.int) }))
      .sort((a, b) => (a.month ?? "9999").localeCompare(b.month ?? "9999")),
  };
}

/** "March 2028" */
export const monthName = (ym: string) => new Date(`${ym}-01T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", year: "numeric" });

/** "2 years 3 months" */
export function spanLabel(months: number) {
  const y = Math.floor(months / 12);
  const m = months % 12;
  return [y ? `${y} year${y === 1 ? "" : "s"}` : "", m ? `${m} month${m === 1 ? "" : "s"}` : ""].filter(Boolean).join(" ") || "this month";
}
