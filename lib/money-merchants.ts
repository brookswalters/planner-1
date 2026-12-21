// Merchants: category rules and the subscription finder (pure, worked out on the device; never sent anywhere).
import { NOT_SPENDING, type Recurring, type Txn } from "./money";

export type Merchant = { key: string; category: string | null; not_sub: boolean };

const NOISE = /\b(pos|debit|purchase|recurring|payment|pmt|ach|card|visa|mc|online|www|com|inc|llc|co)\b/g;

/**
 * A merchant's name without the noise banks add: "SQ *BLUE BOTTLE #123 OAKLAND CA" → "blue bottle oakland ca",
 * "NETFLIX.COM 866-579-7172" → "netflix". Empty when nothing is left.
 */
export function merchantKey(description: string): string {
  return description
    .toLowerCase()
    .replace(/^(sq|tst|sp|pp|paypal|py|in|dd|apl|amzn mktp)\s*\*\s*/, "") // card processor prefixes
    .replace(/\*.*$/, "") // "AMAZON PRIME*2K4L1" → "amazon prime"
    .replace(/\.(com|net|org|co)\b/g, " ")
    .replace(/[0-9#]+/g, " ")
    .replace(/[^a-z& ]+/g, " ")
    .replace(NOISE, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
}

/** The rule that covers a description: the longest saved merchant key it contains. */
export function ruleFor(description: string, rules: Merchant[]): Merchant | null {
  const k = merchantKey(description);
  if (!k) return null;
  let best: Merchant | null = null;
  for (const r of rules) {
    if (!r.category || r.key.length < 2) continue;
    if ((` ${k} `).includes(` ${r.key} `) && (!best || r.key.length > best.key.length)) best = r;
  }
  return best;
}

/** Rows with your category rules applied (transfers and income keep theirs). */
export function applyRules<T extends Pick<Txn, "description" | "category">>(rows: T[], rules: Merchant[]): T[] {
  if (!rules.some((r) => r.category)) return rows;
  return rows.map((t) => {
    if (NOT_SPENDING.has(t.category)) return t;
    const r = ruleFor(t.description, rules);
    return r && r.category !== t.category ? { ...t, category: r.category! } : t;
  });
}

/** Other transactions a new rule would change: same merchant, different category. */
export function sameMerchant(txns: Txn[], key: string, category: string): Txn[] {
  return txns.filter((t) => t.id && t.category !== category && !NOT_SPENDING.has(t.category) && (` ${merchantKey(t.description)} `).includes(` ${key} `));
}

// ---- Subscription finder -------------------------------------------------------------------------

export type Cadence = "monthly" | "yearly";
export type Found = {
  key: string;
  name: string; // the latest description, as the bank wrote it
  cadence: Cadence;
  amount: number; // latest charge, positive
  previous: number | null; // the charge before it, when the price changed
  last: string; // date of the latest charge
  next: string; // when the next one is due
  count: number;
  category: string;
  account: string | null;
  isNew: boolean; // started within the last 2 months
};
export type PriceChange = { bill: Recurring; charged: number; on: string };

const DAY = 864e5;
const days = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / DAY);
const plus = (d: string, n: number) => new Date(Date.parse(d + "T12:00:00Z") + n * DAY).toISOString().slice(0, 10);
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(2, 0.25 * Math.max(a, b));

/** Does a bill cover this merchant? Names compared the same cleaned-up way, either containing the other. */
export function billFor(key: string, bills: Recurring[]): Recurring | null {
  for (const b of bills) {
    const bk = merchantKey(b.name);
    if (bk.length >= 3 && ((` ${key} `).includes(` ${bk} `) || (` ${bk} `).includes(` ${key} `))) return b;
  }
  return null;
}

/**
 * Charges that repeat each month (two or more, about a month apart) or each year, still going, at about the
 * same price. Leaves out merchants you said aren't subscriptions; ones already a bill come back as price changes
 * when the latest charge differs from the bill.
 */
export function findSubscriptions(txns: Txn[], bills: Recurring[], merchants: Merchant[], today: string): { found: Found[]; changes: PriceChange[] } {
  const no = new Set(merchants.filter((m) => m.not_sub).map((m) => m.key));
  const groups = new Map<string, Txn[]>();
  for (const t of txns) {
    if (t.amount >= 0 || NOT_SPENDING.has(t.category)) continue;
    const k = merchantKey(t.description);
    if (k.length < 3) continue;
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }
  const found: Found[] = [];
  const changes: PriceChange[] = [];
  for (const [key, list] of groups) {
    if ([...no].some((n) => (` ${key} `).includes(` ${n} `))) continue;
    // one charge per day at most, oldest first
    const byDay = new Map<string, Txn>();
    for (const t of list) if (!byDay.has(t.posted_on)) byDay.set(t.posted_on, t);
    const ch = [...byDay.values()].sort((a, b) => a.posted_on.localeCompare(b.posted_on));
    if (ch.length < 2) continue;
    const gaps = ch.slice(1).map((t, i) => days(ch[i].posted_on, t.posted_on));
    const g = median(gaps);
    const cadence: Cadence | null = g >= 26 && g <= 35 && gaps.every((x) => x >= 20 && x <= 40) ? "monthly" : g >= 350 && g <= 380 ? "yearly" : null;
    if (!cadence) continue;
    const amts = ch.map((t) => -t.amount);
    const last = ch[ch.length - 1];
    const amount = amts[amts.length - 1];
    const before = amts.slice(0, -1);
    // same price each time (allowing one change at the end)
    const typical = median(before);
    if (!before.every((a) => near(a, typical)) || !near(amount, typical)) continue;
    const period = cadence === "monthly" ? 30 : 365;
    if (days(last.posted_on, today) > period * 1.5 + 5) continue; // stopped
    const previous = Math.abs(amount - before[before.length - 1]) >= 0.5 ? before[before.length - 1] : null;
    const bill = billFor(key, bills);
    if (bill) {
      const billAmt = Math.abs(bill.amount);
      if (billAmt > 0 && Math.abs(billAmt - amount) >= 0.5 && near(billAmt, amount)) changes.push({ bill, charged: amount, on: last.posted_on });
      continue;
    }
    found.push({
      key,
      name: last.description,
      cadence,
      amount,
      previous,
      last: last.posted_on,
      next: plus(last.posted_on, cadence === "monthly" ? Math.round(g) : 365),
      count: ch.length,
      category: last.category,
      account: last.account,
      isNew: days(ch[0].posted_on, today) <= 62,
    });
  }
  found.sort((a, b) => Number(b.isNew) - Number(a.isNew) || Number(b.previous != null) - Number(a.previous != null) || b.amount - a.amount);
  return { found, changes };
}

/** A tidy bill name from a bank description: "NETFLIX.COM 866-579" → "Netflix". */
export function billName(description: string) {
  const k = merchantKey(description) || description.trim().toLowerCase();
  return k.replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 60);
}

/** Monthly cost of what was found (yearly ones spread over 12 months). */
export function foundMonthly(found: Found[]) {
  return Math.round(found.reduce((s, f) => s + (f.cadence === "monthly" ? f.amount : f.amount / 12), 0) * 100) / 100;
}

/** A charge on a card shouldn't come out of checking in the forecast. */
export const looksLikeCard = (account: string | null) => !!account && /card|amex|american express|visa|mastercard|discover|credit|platinum|sapphire|freedom/i.test(account);
