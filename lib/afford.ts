// Rent check (pure): what a place's rent would leave you each month, from your own bills and paychecks in Money.
// Worked out in your browser only: never saved to the shared apartment tables, never sent to Claude.

import { monthlyCost, type Recurring } from "@/lib/money";

export type Budget = {
  /** Paychecks a month. */
  income: number;
  /** Every other bill a month, not counting rent you pay now. */
  bills: number;
  /** Rent you pay now (bills named or filed as rent), which the new place replaces. */
  rentNow: number;
  savings: number;
};

const r2 = (n: number) => Math.round(n * 100) / 100;
export const isRent = (r: Pick<Recurring, "name" | "category">) => /\brent\b/i.test(r.name) || /^(rent|housing|mortgage & rent)$/i.test(r.category ?? "");

export function budgetFrom(recurring: Recurring[]): Budget {
  let income = 0,
    bills = 0,
    rentNow = 0,
    savings = 0;
  for (const r of recurring) {
    if (!r.active) continue;
    const m = monthlyCost(r);
    if (r.kind === "income") income += m;
    else if (r.kind === "savings") savings += m;
    else if (isRent(r)) rentNow += m;
    else bills += m;
  }
  return { income: r2(income), bills: r2(bills), rentNow: r2(rentNow), savings: r2(savings) };
}

export type Afford = { yours: number; left: number; pct: number; level: "ok" | "tight" | "short" };

/**
 * Your part of a place's monthly cost (rent, fees, pet rent) at your share, what's left after your other bills
 * and savings, and the share of your paychecks it takes. Over 30% or less than a tenth of pay left is tight.
 */
export function afford(b: Budget, monthly: number, sharePct: number): Afford | null {
  if (!(b.income > 0)) return null;
  const yours = r2((monthly * Math.min(100, Math.max(0, sharePct))) / 100);
  const left = r2(b.income - b.bills - b.savings - yours);
  const pct = Math.round((yours / b.income) * 100);
  return { yours, left, pct, level: left < 0 ? "short" : pct > 30 || left < b.income * 0.1 ? "tight" : "ok" };
}
