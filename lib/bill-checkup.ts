// Bills checkup (pure): each bill against what actually came out in your imported transactions for a month.
// Worked out on the device from your own Money; never sent anywhere.

import { addMonths, datesInMonth, hasRange, num, type Recurring, type Txn } from "./money";
import { merchantKey } from "./money-merchants";
import { isPrivateCharge } from "./sports";

export type CheckStatus = "ok" | "higher" | "lower" | "double" | "missing" | "later";
export type CheckRow = {
  bill: Recurring;
  due: string[];
  charges: Txn[];
  charged: number;
  /** What the bill says, per payment: [low, high] (the same number twice for a set amount). */
  expected: [number, number];
  status: CheckStatus;
};

const DAY = 864e5;
const plus = (d: string, n: number) => new Date(Date.parse(d + "T12:00:00Z") + n * DAY).toISOString().slice(0, 10);
const r2 = (n: number) => Math.round(n * 100) / 100;

/** The bank-name key a bill matches: its saved match, else its own name cleaned up the same way. */
export const billKey = (r: Pick<Recurring, "name"> & { match_key?: string | null }) => r.match_key || merchantKey(r.name);

/** Does this charge belong to the bill? Same cleaned-up name, either containing the other. */
export function chargeMatches(r: Pick<Recurring, "name"> & { match_key?: string | null }, t: Pick<Txn, "description">) {
  const bk = billKey(r);
  const tk = merchantKey(t.description);
  if (bk.length < 3 || tk.length < 3) return false;
  return (` ${tk} `).includes(` ${bk} `) || (!r.match_key && (` ${bk} `).includes(` ${tk} `));
}

/** Bills the checkup looks at: active bills and paychecks (not savings transfers, not private charges, not skipped). */
export function checkable(bills: (Recurring & { match_key?: string | null })[]) {
  return bills.filter(
    (r) => r.active && r.kind !== "savings" && r.match_key !== "-" && !isPrivateCharge({ description: r.name, category: r.category ?? "", account: null }),
  );
}

/**
 * For a month (YYYY-MM) and the date your import runs through: each bill's due dates that month, the charges that
 * match it (from 5 days before the first due date to 7 after the last), and how they compare.
 */
export function checkup(bills: (Recurring & { match_key?: string | null })[], txns: Txn[], ym: string, through: string): CheckRow[] {
  const rows: CheckRow[] = [];
  // Card payments and paychecks count too (they're filed as transfers or income), so only private charges stay out.
  const pool = txns.filter((t) => !isPrivateCharge(t));
  for (const r of checkable(bills)) {
    const due = datesInMonth(r, ym, `${ym}-01`);
    if (!due.length) continue;
    const income = r.kind === "income";
    const per: [number, number] = hasRange(r) ? [num(r.amount_low), num(r.amount_high)] : [Math.abs(num(r.amount)), Math.abs(num(r.amount))];
    const from = plus(due[0], -5);
    const to = plus(due[due.length - 1], 7);
    const charges = pool
      .filter((t) => t.posted_on >= from && t.posted_on <= to && (income ? t.amount > 0 : t.amount < 0) && chargeMatches(r, t))
      .sort((a, b) => a.posted_on.localeCompare(b.posted_on));
    const charged = r2(charges.reduce((s, t) => s + Math.abs(num(t.amount)), 0));
    // Only payments whose window has been imported count.
    const counted = due.filter((d) => plus(d, 3) <= through);
    let status: CheckStatus;
    if (!charges.length) status = counted.length ? "missing" : "later";
    else if (charges.length > due.length && charges.length >= 2 && new Set(charges.map((c) => Math.round(Math.abs(c.amount)))).size < charges.length) status = "double";
    else {
      const n = Math.max(charges.length, 1);
      const [lo, hi] = [per[0] * n, per[1] * n];
      const slack = Math.max(1, hi * 0.03);
      status = per[1] === 0 ? "ok" : charged > hi + slack ? "higher" : charged < lo - slack ? "lower" : "ok";
    }
    rows.push({ bill: r, due, charges, charged, expected: per, status });
  }
  const order: CheckStatus[] = ["double", "higher", "missing", "lower", "ok", "later"];
  return rows.sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || a.due[0].localeCompare(b.due[0]));
}

/** Months to offer: the one your import runs through and the two before it. */
export const checkupMonths = (through: string) => [0, -1, -2].map((n) => addMonths(through.slice(0, 7), n));

/** Charges in a month that could be this bill (same direction), closest amount first, for "Match a charge". */
export function candidates(r: Recurring, txns: Txn[], ym: string) {
  const want = hasRange(r) ? (num(r.amount_low) + num(r.amount_high)) / 2 : Math.abs(num(r.amount));
  const income = r.kind === "income";
  const seen = new Set<string>();
  return txns
    .filter((t) => t.posted_on.startsWith(ym) && (income ? t.amount > 0 : t.amount < 0) && !isPrivateCharge(t) && merchantKey(t.description).length >= 3)
    .sort((a, b) => Math.abs(Math.abs(a.amount) - want) - Math.abs(Math.abs(b.amount) - want))
    .filter((t) => {
      const k = merchantKey(t.description);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, 12);
}
