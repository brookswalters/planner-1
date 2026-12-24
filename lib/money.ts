// Money: the forecast (from the Money Forecast app) and the dashboard numbers (from the Finance
// Dashboard), as pure functions shared by the page, the importer and tests. Never sent to Claude.

export type EntryKind = "bill" | "card" | "income" | "savings" | "oneoff";
export type AccountKind = "checking" | "savings" | "card" | "plan" | "loan" | "betting" | "other";

export type MoneySettings = {
  user_id: string;
  cushion: number;
  checking_account_id: string | null;
  set_up_at: string | null;
  /** Which end of a bill's range the forecast plans with. */
  varies_plan?: "low" | "mid" | "high";
  import_remind?: boolean;
  import_nudged_on?: string | null;
  last_import_at?: string | null;
  last_import_rows?: number | null;
  last_import_through?: string | null;
};
export type Account = {
  id: string;
  name: string;
  kind: AccountKind;
  balance: number;
  as_of: string | null;
  due_day: number | null;
  credit_limit: number | null;
  apr: number | null;
  promo_apr_ends: string | null;
  note: string | null;
  sort: number;
  archived: boolean;
};
export type Recurring = {
  id: string;
  name: string;
  amount: number;
  kind: EntryKind;
  freq: "monthly" | "biweekly" | "yearly";
  day: number | null;
  anchor: string | null;
  end_on: string | null;
  category: string | null;
  autopay: boolean;
  share: number | null;
  split_with: string | null;
  in_forecast: boolean;
  account_id: string | null;
  active: boolean;
  /** A bill that changes each month (amount 0): about how low and how high it runs. */
  amount_low?: number | null;
  amount_high?: number | null;
  /** Bills checkup: the bank's name for it when that differs from the bill's, or "-" to leave it out. */
  match_key?: string | null;
};
export type Entry = {
  id: string;
  recurring_id: string | null;
  account_id: string | null;
  on_date: string;
  name: string;
  amount: number;
  kind: EntryKind;
  note: string | null;
  done: boolean;
  cleared_on: string | null;
  settled: boolean;
  created_at?: string;
  /** Copied from a bill that varies; while `estimated`, the forecast plans with this range. */
  amount_low?: number | null;
  amount_high?: number | null;
  estimated?: boolean;
};
export type Txn = {
  id?: string;
  posted_on: string;
  description: string;
  category: string;
  amount: number;
  account: string | null;
  source?: string;
  import_key?: string | null;
  alert?: "higher" | "double" | "new" | null;
  alert_ok?: boolean;
  created_at?: string;
};
export type Budget = { id?: string; category: string; monthly: number };
export type MoneyGoal = {
  id: string;
  name: string;
  kind: "save" | "payoff";
  target: number | null;
  saved: number;
  target_date: string | null;
  per_paycheck: number | null;
  note: string | null;
};

export const KIND_LABEL: Record<EntryKind, string> = { bill: "Bill", card: "Card payment", income: "Income", savings: "Savings", oneoff: "One-off" };
export const ACCOUNT_KIND_LABEL: Record<AccountKind, string> = {
  checking: "Checking",
  savings: "Savings",
  card: "Credit card",
  plan: "Payment plan",
  loan: "Loan",
  betting: "Other balance",
  other: "Other",
};
/** Owed, not owned. */
export const isLiability = (k: AccountKind) => k === "card" || k === "plan" || k === "loan";

/** Categories that aren't spending: moving money between your own accounts, and pay. */
export const NOT_SPENDING = new Set(["Transfer", "Income", "Credit Card Payment", "Internal Transfers"]);

// ---- small helpers ------------------------------------------------------------------------------

const r2 = (n: number) => Math.round(n * 100) / 100;
export const num = (v: unknown) => (v == null || v === "" ? 0 : Number(v));

export function money(n: number, opts: { cents?: boolean } = {}) {
  const cents = opts.cents ?? true;
  const s = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
  return `${n < 0 ? "−" : ""}$${s}`;
}
export const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function ordinal(n: number) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

const pd = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
const iso = (d: Date) => d.toISOString().slice(0, 10);
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m is 1-based
export const addDaysISO = (s: string, n: number) => {
  const d = pd(s);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
};
export const monthOf = (s: string) => s.slice(0, 7);
export function addMonths(ym: string, n: number) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return iso(d).slice(0, 7);
}
export const dayLabel = (s: string) => pd(s).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
export const shortDay = (s: string) => pd(s).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
export const monthLabel = (ym: string) => pd(ym + "-01").toLocaleDateString("en-US", { timeZone: "UTC", month: "long", year: "numeric" });

// ---- the forecast -------------------------------------------------------------------------------

export type Row = Entry & { bal: number };

/** Entries still on the list (cleared ones drop off once the balance is updated), oldest first, with the running balance. */
export function forecastRows(start: number, entries: Entry[]): Row[] {
  const list = entries
    .filter((e) => !e.settled)
    // By date; on the same day money in lands first (a paycheck funds that day's savings), then in the order added.
    .sort(
      (a, b) =>
        a.on_date.localeCompare(b.on_date) ||
        Number(num(a.amount) <= 0) - Number(num(b.amount) <= 0) ||
        (a.created_at ?? "").localeCompare(b.created_at ?? ""),
    );
  let bal = start;
  return list.map((e) => {
    bal = r2(bal + num(e.amount));
    return { ...e, bal };
  });
}

export function lowPoint(start: number, asOf: string, rows: Row[]) {
  let low = { bal: start, date: asOf };
  for (const r of rows) if (r.bal < low.bal) low = { bal: r.bal, date: r.on_date };
  return low;
}

export function forecastStats(rows: Row[]) {
  const end = rows.length ? rows[rows.length - 1] : null;
  const toSavings = r2(rows.filter((r) => r.kind === "savings").reduce((s, r) => s - num(r.amount), 0));
  const left = rows.filter((r) => !r.done).length;
  return { end, toSavings, left };
}

/** The dates a recurring item lands on in a month (YYYY-MM), on or after `from`. */
export function datesInMonth(r: Pick<Recurring, "freq" | "day" | "anchor" | "end_on">, ym: string, from: string): string[] {
  const [y, m] = ym.split("-").map(Number);
  const first = `${ym}-01`;
  const last = `${ym}-${String(daysInMonth(y, m)).padStart(2, "0")}`;
  const out: string[] = [];
  if (r.freq === "biweekly") {
    if (!r.anchor) return [];
    let d = r.anchor;
    // Step back far enough, then forward in 14-day steps.
    while (d > first) d = addDaysISO(d, -14 * 26);
    while (d < first) d = addDaysISO(d, 14);
    while (d <= last) {
      out.push(d);
      d = addDaysISO(d, 14);
    }
  } else if (r.freq === "yearly") {
    // anchor is a date it's due; it lands on that month and day every year
    if (!r.anchor || Number(r.anchor.slice(5, 7)) !== m) return [];
    const day = Math.min(Number(r.anchor.slice(8, 10)), daysInMonth(y, m));
    out.push(`${ym}-${String(day).padStart(2, "0")}`);
  } else {
    const day = Math.min(Math.max(1, r.day ?? 1), daysInMonth(y, m));
    out.push(`${ym}-${String(day).padStart(2, "0")}`);
  }
  // A monthly item with a later anchor (a plan that starts next month) waits for it.
  return out.filter((d) => d >= from && (!r.end_on || d <= r.end_on) && (r.freq !== "monthly" || !r.anchor || d >= r.anchor));
}

export type EntryDraft = Omit<Entry, "id" | "done" | "cleared_on" | "settled" | "created_at">;

export type Drift = {
  entry: Entry;
  /** Set when the payment should come off the forecast. */
  remove: string | null;
  patch: Partial<Entry>;
  /** Plain-language differences, e.g. "name: Old → New". */
  changes: string[];
};

const daysApart = (a: string, b: string) => (Date.parse(a + "T00:00:00Z") - Date.parse(b + "T00:00:00Z")) / 86_400_000;
const usd = (v: number) => `$${Math.abs(v).toFixed(2)}`;

/**
 * Forecast payments (not paid, today or later) that no longer match the bill they came from: renamed, a new
 * amount or range, kind, account or day, or a bill that was stopped, ended or taken out of the forecast.
 * With `prev` (the bill before an edit), an amount only follows when the payment still had the old amount,
 * so a month you changed by hand keeps its amount.
 */
export function billDrift(recurring: Recurring[], entries: Entry[], today: string, prev?: Recurring): Drift[] {
  const byId = new Map(recurring.map((r) => [r.id, r]));
  const taken = new Set(entries.map((e) => `${e.recurring_id}|${e.on_date}`));
  const out: Drift[] = [];
  const drop = (entry: Entry, why: string) => out.push({ entry, remove: why, patch: {}, changes: [] });
  for (const e of entries) {
    if (e.done || e.settled || e.on_date < today || !e.recurring_id) continue;
    const r = byId.get(e.recurring_id);
    // Money loads active bills only, so a payment whose bill isn't in the list belongs to one you stopped.
    if (!r || !r.active) {
      drop(e, "the bill was stopped");
      continue;
    }
    if (!r.in_forecast) {
      drop(e, "the bill isn't in the forecast anymore");
      continue;
    }
    if (r.end_on && e.on_date > r.end_on) {
      drop(e, "the bill ends before then");
      continue;
    }
    const patch: Partial<Entry> = {};
    const changes: string[] = [];
    if (e.name !== r.name) {
      patch.name = r.name;
      changes.push(`name: ${e.name} → ${r.name}`);
    }
    if (e.kind !== r.kind) {
      patch.kind = r.kind;
      changes.push("type");
    }
    if ((e.account_id ?? null) !== (r.account_id ?? null)) {
      patch.account_id = r.account_id ?? null;
      changes.push("account");
    }
    if (hasRange(r)) {
      // A month you already entered the real amount for keeps it.
      const wasOld = !e.estimated && prev && !hasRange(prev) && num(e.amount) === num(prev.amount);
      if ((e.estimated && (num(e.amount_low) !== num(r.amount_low) || num(e.amount_high) !== num(r.amount_high))) || wasOld) {
        Object.assign(patch, { amount_low: r.amount_low ?? 0, amount_high: num(r.amount_high), amount: -num(r.amount_high), estimated: true });
        changes.push(`amount: ${e.estimated ? rangeLabel(e.amount_low, e.amount_high) : usd(num(e.amount))} → ${rangeLabel(r.amount_low, r.amount_high)}`);
      }
    } else if (num(r.amount) !== 0 && (e.estimated || num(e.amount) !== num(r.amount))) {
      if (e.estimated || !prev || num(e.amount) === num(prev.amount)) {
        Object.assign(patch, { amount: num(r.amount), amount_low: null, amount_high: null, estimated: false });
        changes.push(`amount: ${e.estimated ? rangeLabel(e.amount_low, e.amount_high) : usd(num(e.amount))} → ${usd(num(r.amount))}`);
      }
    }
    const ym = e.on_date.slice(0, 7);
    const dates = datesInMonth(r, ym, `${ym}-01`);
    if (!dates.includes(e.on_date)) {
      if (!dates.length) {
        drop(e, "the bill isn't due that month anymore");
        continue;
      }
      const to = dates.reduce((a, b) => (Math.abs(daysApart(b, e.on_date)) < Math.abs(daysApart(a, e.on_date)) ? b : a));
      if (taken.has(`${r.id}|${to}`)) {
        drop(e, "it's already in the forecast on the new day");
        continue;
      }
      if (to >= today) {
        patch.on_date = to;
        changes.push(`day: ${dayLabel(e.on_date)} → ${dayLabel(to)}`);
      }
    }
    if (Object.keys(patch).length) out.push({ entry: e, remove: null, patch, changes });
  }
  return out;
}


/** "Fill in month": every active recurring item that goes through checking, skipping anything already there. */
export function fillMonth(recurring: Recurring[], entries: Entry[], ym: string, asOf: string): EntryDraft[] {
  const added: EntryDraft[] = [];
  for (const r of recurring) {
    if (!r.active || !r.in_forecast) continue;
    for (const d of datesInMonth(r, ym, asOf)) {
      const dup = [...entries, ...added].some((e) => e.on_date === d && (e.recurring_id === r.id || e.name.toLowerCase() === r.name.toLowerCase()));
      if (dup) continue;
      const range = hasRange(r);
      added.push({
        recurring_id: r.id,
        account_id: r.account_id,
        on_date: d,
        name: r.name,
        // A bill that varies starts at the high end; the forecast re-plans it from the range.
        amount: range ? -num(r.amount_high) : num(r.amount),
        kind: r.kind,
        note: null,
        // Every row has the same keys: a multi-row insert needs that.
        amount_low: range ? (r.amount_low ?? 0) : null,
        amount_high: range ? num(r.amount_high) : null,
        estimated: range,
      });
    }
  }
  return added;
}

/** Months offered by "Fill in month": this one and the next five; defaults to the month after the last entry. */
export function fillMonthOptions(asOf: string, entries: Entry[]) {
  const opts = Array.from({ length: 6 }, (_, i) => addMonths(monthOf(asOf), i));
  const lastEntry = entries.filter((e) => !e.settled).map((e) => e.on_date).sort().at(-1);
  let def = opts[1];
  if (lastEntry && opts.includes(addMonths(monthOf(lastEntry), 1))) def = addMonths(monthOf(lastEntry), 1);
  return { opts, def };
}

// ---- the dashboard ------------------------------------------------------------------------------

/** Net spending by category for a month (refunds count against their category). */
export function spendingByCategory(txns: Txn[], ym: string) {
  const out = new Map<string, number>();
  for (const t of txns) {
    if (!t.posted_on.startsWith(ym) || NOT_SPENDING.has(t.category)) continue;
    out.set(t.category, r2((out.get(t.category) ?? 0) - num(t.amount)));
  }
  return out;
}

export type BudgetLine = { category: string; budget: number | null; spent: number };

/** Budgeted categories first (in budget order), then other categories with spending, largest first. */
export function budgetLines(txns: Txn[], budgets: Budget[], ym: string): BudgetLine[] {
  const spent = spendingByCategory(txns, ym);
  const lines: BudgetLine[] = budgets.map((b) => ({ category: b.category, budget: num(b.monthly), spent: Math.max(0, spent.get(b.category) ?? 0) }));
  const have = new Set(budgets.map((b) => b.category));
  const rest = [...spent.entries()].filter(([c, v]) => !have.has(c) && v > 0).sort((a, b) => b[1] - a[1]);
  for (const [c, v] of rest) lines.push({ category: c, budget: null, spent: v });
  return lines;
}

export type MonthFlow = { month: string; income: number; spending: number };

/** Income (category Income) vs spending (everything but transfers and income) by month, oldest first. */
export function incomeVsSpending(txns: Txn[], months?: number): MonthFlow[] {
  const by = new Map<string, MonthFlow>();
  for (const t of txns) {
    const m = monthOf(t.posted_on);
    const f = by.get(m) ?? { month: m, income: 0, spending: 0 };
    if (t.category === "Income") f.income = r2(f.income + num(t.amount));
    else if (!NOT_SPENDING.has(t.category)) f.spending = r2(f.spending - num(t.amount));
    by.set(m, f);
  }
  const list = [...by.values()].sort((a, b) => a.month.localeCompare(b.month));
  return months ? list.slice(-months) : list;
}

/** Money that went out in a category this month (gross, payouts not netted): the Goals tile's "spent this month". */
export function grossSpent(txns: Txn[], category: string, ym: string) {
  return r2(txns.filter((t) => t.category === category && t.posted_on.startsWith(ym) && num(t.amount) < 0).reduce((s, t) => s - num(t.amount), 0));
}

/** What a recurring item costs you per month (your share if it's split; every-2-weeks ≈ 26/12; yearly ÷ 12). */
export function monthlyCost(r: Recurring) {
  // A bill that varies counts at the middle of its range.
  const amt = Math.abs(r.share ?? (hasRange(r) ? (num(r.amount_low) + num(r.amount_high)) / 2 : num(r.amount)));
  return r2(r.freq === "biweekly" ? (amt * 26) / 12 : r.freq === "yearly" ? amt / 12 : amt);
}

/** The next date a yearly item is due, on or after `today`. */
export function nextYearly(anchor: string, today: string) {
  const md = anchor.slice(5);
  const y = Number(today.slice(0, 4));
  const fit = (yr: number) => {
    const [m, d] = md.split("-").map(Number);
    return `${yr}-${String(m).padStart(2, "0")}-${String(Math.min(d, daysInMonth(yr, m))).padStart(2, "0")}`;
  };
  const thisYear = fit(y);
  return thisYear >= today ? thisYear : fit(y + 1);
}

export type YearlyLine = { bill: Recurring; next: string; amount: number; monthly: number; months: number };
export const YEARLY_GOAL = "Yearly bills";

/**
 * Yearly bills and what to put aside for them: a twelfth of each a month. `months` is how many monthly
 * set-asides are left before it's due (at least 1), for "set aside $X a month to cover it in time".
 */
export function yearlySetAside(recurring: Recurring[], today: string) {
  const lines: YearlyLine[] = recurring
    .filter((r) => r.active && r.freq === "yearly" && r.anchor && num(r.amount) < 0)
    .map((r) => {
      const next = nextYearly(r.anchor!, today);
      const amount = Math.abs(r.share ?? num(r.amount));
      const months = Math.max(1, (Number(next.slice(0, 4)) - Number(today.slice(0, 4))) * 12 + Number(next.slice(5, 7)) - Number(today.slice(5, 7)));
      return { bill: r, next, amount, monthly: r2(amount / 12), months };
    })
    .sort((a, b) => a.next.localeCompare(b.next));
  const total = r2(lines.reduce((s, l) => s + l.amount, 0));
  return { lines, total, monthly: r2(total / 12) };
}

/** The set-aside per paycheck, from how often you're paid (every 2 weeks → 12/26 of the monthly amount). */
export function perPaycheck(monthly: number, recurring: Recurring[]) {
  const pay = recurring.find((r) => r.active && r.kind === "income");
  return r2(pay?.freq === "biweekly" ? (monthly * 12) / 26 : monthly);
}

export function netWorth(accounts: Account[]) {
  let assets = 0;
  let owed = 0;
  for (const a of accounts) {
    if (a.archived) continue;
    if (isLiability(a.kind)) owed += num(a.balance);
    else assets += num(a.balance);
  }
  return { assets: r2(assets), owed: r2(owed), net: r2(assets - owed) };
}

// ---- weekly review --------------------------------------------------------------------------------

/** Bills and card payments due in a week, how many cleared by their date, and debt paid down. */
export function moneyWeek(entries: Entry[], accounts: Account[], weekStart: string) {
  const end = addDaysISO(weekStart, 6);
  const debtIds = new Set(accounts.filter((a) => isLiability(a.kind)).map((a) => a.id));
  const due = entries.filter((e) => (e.kind === "bill" || e.kind === "card") && e.on_date >= weekStart && e.on_date <= end);
  const onTime = due.filter((e) => e.done && (!e.cleared_on || e.cleared_on <= e.on_date)).length;
  const debt = entries
    .filter((e) => e.done && e.cleared_on && e.cleared_on >= weekStart && e.cleared_on <= end)
    .filter((e) => e.kind === "card" || (e.account_id != null && debtIds.has(e.account_id)))
    .reduce((s, e) => s - num(e.amount), 0);
  return { bills_due: due.length, bills_on_time: onTime, debt_paid: r2(Math.max(0, debt)) };
}

// ---- CSV import (Rocket Money, and simple date/description/amount files) -------------------------

/** RFC 4180-ish: quoted fields, doubled quotes, commas and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let f = "";
  let q = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') {
        f += '"';
        i++;
      } else if (c === '"') q = false;
      else f += c;
    } else if (c === '"') q = true;
    else if (c === ",") {
      row.push(f);
      f = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(f);
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
      f = "";
    } else f += c;
  }
  row.push(f);
  if (row.some((x) => x.trim() !== "")) rows.push(row);
  return rows;
}

function toISODate(v: string): string | null {
  const t = v.trim();
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${y}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  }
  return null;
}
const toAmount = (v: string) => {
  const t = v.replace(/[$,\s]/g, "");
  const neg = /^\(.*\)$/.test(t);
  const n = Number(t.replace(/[()]/g, ""));
  return Number.isFinite(n) ? (neg ? -n : n) : NaN;
};

export type CsvImport = {
  format: "rocket" | "simple";
  rows: Txn[];
  skipped: number; // rows Rocket Money marks as ignored, or that couldn't be read
};

/**
 * Rocket Money's "Export transactions" CSV (Date, Original Date, Account Type, Account Name, Account Number,
 * Institution Name, Name, Custom Name, Amount, Description, Category, Note, Ignored From, Tax Deductible),
 * or any CSV with date / description / amount columns. Rocket Money writes spending as positive numbers;
 * here spending is negative, so its amounts are flipped (`flip` undoes that if a file comes out backwards).
 */
export function parseTransactionsCsv(text: string, opts: { flip?: boolean } = {}): CsvImport | null {
  const all = parseCsv(text);
  if (all.length < 2) return null;
  const header = all[0].map((h) => h.trim().toLowerCase());
  const col = (...names: string[]) => header.findIndex((h) => names.includes(h));
  const rocket = header.includes("account name") && header.includes("name") && header.includes("amount") && header.includes("ignored from");
  const cDate = col("date", "transaction date", "posted date", "trans date");
  const cAmt = col("amount", "transaction amount");
  const cDesc = rocket ? header.indexOf("name") : col("description", "name", "merchant", "payee", "memo");
  const cCustom = rocket ? header.indexOf("custom name") : -1;
  const cCat = col("category");
  const cAcct = rocket ? header.indexOf("account name") : col("account", "account name");
  const cNum = rocket ? header.indexOf("account number") : -1;
  const cIgnored = rocket ? header.indexOf("ignored from") : -1;
  if (cDate < 0 || cAmt < 0 || cDesc < 0) return null;

  const sign = (rocket ? -1 : 1) * (opts.flip ? -1 : 1);
  const rows: Txn[] = [];
  let skipped = 0;
  const seen = new Map<string, number>();
  for (const r of all.slice(1)) {
    const date = toISODate(r[cDate] ?? "");
    const amt = toAmount(r[cAmt] ?? "");
    if (!date || !Number.isFinite(amt) || amt === 0) {
      skipped++;
      continue;
    }
    if (cIgnored >= 0 && (r[cIgnored] ?? "").trim()) {
      skipped++;
      continue;
    }
    const desc = ((cCustom >= 0 && r[cCustom]?.trim()) || r[cDesc] || "").trim();
    const acctName = cAcct >= 0 ? (r[cAcct] ?? "").trim() : "";
    const last4 = cNum >= 0 ? (r[cNum] ?? "").replace(/\D/g, "").slice(-4) : "";
    const account = acctName ? (last4 ? `${acctName} …${last4}` : acctName) : null;
    const t: Txn = {
      posted_on: date,
      description: desc.slice(0, 200),
      category: (cCat >= 0 && r[cCat]?.trim()) || "Other",
      amount: r2(amt * sign),
      account,
      source: rocket ? "rocket" : "csv",
    };
    const base = importKeyBase(t);
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    t.import_key = `${base}#${n}`;
    rows.push(t);
  }
  return { format: rocket ? "rocket" : "simple", rows, skipped };
}

/** Same transaction, same key: date, amount, description and account, plus which repeat of it this is. */
export function importKeyBase(t: Pick<Txn, "posted_on" | "amount" | "description" | "account">) {
  return [t.posted_on, num(t.amount).toFixed(2), t.description.trim().toLowerCase(), (t.account ?? "").trim().toLowerCase()].join("|");
}

/** How many days apart a charge can post and still look like one you have (pending → posted moves the date). */
export const NEAR_DAYS = 3;

/**
 * Rows in an import that look like a transaction you already have: same account and amount, posted within
 * NEAR_DAYS days. A saved transaction that's also in this file (same key) can't be the match: it's its own row.
 * Each saved one matches at most one row, closest dates first. Returns row index → the saved transaction.
 */
export function nearMatches(rows: Txn[], have: Txn[], skip: Set<number> = new Set(), days = NEAR_DAYS): Map<number, Txn> {
  const inFile = new Set(rows.map((r) => r.import_key).filter(Boolean));
  const acct = (t: Txn) => (t.account ?? "").trim().toLowerCase();
  const dayNum = (d: string) => Date.parse(d + "T00:00:00Z") / 86400000;
  const pool = have.filter((h) => !(h.import_key && inFile.has(h.import_key)));
  const pairs: { i: number; j: number; gap: number }[] = [];
  rows.forEach((r, i) => {
    if (skip.has(i)) return;
    const amt = num(r.amount).toFixed(2);
    pool.forEach((h, j) => {
      if (num(h.amount).toFixed(2) !== amt || acct(h) !== acct(r)) return;
      const gap = Math.abs(dayNum(h.posted_on) - dayNum(r.posted_on));
      if (gap <= days) pairs.push({ i, j, gap });
    });
  });
  pairs.sort((a, b) => a.gap - b.gap || a.i - b.i);
  const out = new Map<number, Txn>();
  const used = new Set<number>();
  for (const p of pairs) {
    if (out.has(p.i) || used.has(p.j)) continue;
    out.set(p.i, pool[p.j]);
    used.add(p.j);
  }
  return out;
}

// ---- bills with a balance (payment plans, loans) -------------------------------------------------

/**
 * How a balance pays off at a bill's amount: how many payments are left, when the last one lands and how
 * much it is. Payments due from `from` on (the next one counts). Null without a balance or an amount.
 */
export function payoff(r: Pick<Recurring, "freq" | "day" | "anchor" | "amount" | "end_on">, balance: number, from: string) {
  const pay = Math.abs(num(r.amount));
  const bal = Math.max(0, num(balance));
  if (!pay || !bal) return null;
  const payments = Math.ceil(Math.round((bal / pay) * 1e6) / 1e6);
  if (payments > 600) return null;
  const dates: string[] = [];
  let ym = monthOf(from);
  for (let guard = 0; dates.length < payments && guard < 1200; guard++) {
    for (const d of datesInMonth({ ...r, end_on: null } as Recurring, ym, from)) if (dates.length < payments) dates.push(d);
    ym = addMonths(ym, 1);
  }
  if (dates.length < payments) return null;
  const last = dates[payments - 1];
  return { payments, last, lastAmount: Math.round((bal - pay * (payments - 1)) * 100) / 100, endsBefore: r.end_on ? r.end_on < last : false };
}

/** Bills that pay down the same plan or loan account, and their combined payment for one payoff estimate. */
export function planGroup(recurring: Recurring[], accountId: string) {
  const bills = recurring.filter((r) => r.active && r.account_id === accountId && r.kind !== "income" && r.kind !== "savings");
  return { bills, perMonth: r2(bills.reduce((s, r) => s + monthlyCost(r), 0)) };
}

/**
 * Payoff for a plan or loan account across every bill that pays it. One bill pays it: that bill's schedule.
 * Several: their combined monthly payment, landing on the earliest bill's day.
 */
export function accountPayoff(recurring: Recurring[], account: Pick<Account, "id" | "balance">, from: string) {
  const { bills, perMonth } = planGroup(recurring, account.id);
  if (!bills.length) return null;
  if (bills.length === 1) return payoff(bills[0], account.balance, from);
  const first = [...bills].sort((a, b) => (a.day ?? 1) - (b.day ?? 1))[0];
  const end = bills.every((b) => b.end_on) ? bills.map((b) => b.end_on!).sort().at(-1)! : null;
  return payoff({ freq: "monthly", day: first.freq === "monthly" ? first.day : 1, anchor: null, amount: -perMonth, end_on: end }, account.balance, from);
}

/**
 * Why a bill looks finished: its end date has passed, or the plan or loan it pays is at zero.
 * Null while it's still going.
 */
export function billFinished(r: Recurring, accounts: Pick<Account, "id" | "kind" | "balance">[], today: string): "ended" | "paid" | null {
  if (r.kind === "income" || r.kind === "savings") return r.end_on && r.end_on < today ? "ended" : null;
  if (r.end_on && r.end_on < today) return "ended";
  const a = r.account_id ? accounts.find((x) => x.id === r.account_id) : null;
  if (a && (a.kind === "plan" || a.kind === "loan") && num(a.balance) <= 0) return "paid";
  return null;
}

// ---- bills that vary (a low and a high) ----------------------------------------------------------

export type VariesPlan = "low" | "mid" | "high";
export const VARIES_PLAN_LABEL: Record<VariesPlan, string> = { low: "Low end", mid: "Middle", high: "High end" };

/** A bill with no set amount but a range to plan with. */
export const hasRange = (r: Pick<Recurring, "amount" | "amount_high">) => num(r.amount) === 0 && r.amount_high != null && num(r.amount_high) > 0;

const pick = (low: number, high: number, plan: VariesPlan) => r2(plan === "low" ? low : plan === "mid" ? (low + high) / 2 : high);

/** What the forecast plans for an entry: its amount, or for an estimate, the chosen end of its range. */
export function plannedAmount(e: Pick<Entry, "amount" | "amount_low" | "amount_high" | "estimated">, plan: VariesPlan) {
  if (!e.estimated || e.amount_high == null) return num(e.amount);
  return -pick(num(e.amount_low), num(e.amount_high), plan);
}

/** Entries with estimates re-planned, for the forecast. */
export const planEntries = (entries: Entry[], plan: VariesPlan) =>
  entries.map((e) => (e.estimated && e.amount_high != null ? { ...e, amount: plannedAmount(e, plan) } : e));

/**
 * How much the estimates still open could swing the forecast: how many, and how much more you'd have if
 * they all came in low, or less if they all came in high, against the plan.
 */
export function variesSpread(entries: Entry[], plan: VariesPlan) {
  const open = entries.filter((e) => e.estimated && e.amount_high != null && !e.done && !e.settled);
  let better = 0;
  let worse = 0;
  for (const e of open) {
    const planned = -plannedAmount(e, plan);
    better += planned - num(e.amount_low);
    worse += num(e.amount_high) - planned;
  }
  return { count: open.length, better: r2(better), worse: r2(worse) };
}

/** "$200–$450" */
export const rangeLabel = (low: number | null | undefined, high: number | null | undefined) =>
  `${money(num(low)).replace(/\.00$/, "")}–${money(num(high)).replace(/\.00$/, "")}`;

// ---- paycheck plan -------------------------------------------------------------------------------

export type PayPeriod = {
  /** The paycheck that starts it; null for what's due before your next one (covered by checking). */
  pay: Row | null;
  start: string;
  /** Last day before the next paycheck (null for the last period: through the end of the forecast). */
  end: string | null;
  incoming: number;
  bills: Row[];
  out: number;
  savings: number;
  /** In minus out and savings: what this paycheck leaves after its bills. */
  left: number;
  /** Balance before the period, at its lowest point, and when it ends. */
  startBal: number;
  low: { bal: number; date: string };
  endBal: number;
};

/**
 * The forecast split at each paycheck: what each one has to cover before the next lands, and what's left.
 * Rows are the forecast's (with running balances, estimates already planned). Paid rows are skipped.
 */
export function payPeriods(start: number, asOf: string, rows: Row[], limit = 8): PayPeriod[] {
  const open = rows.filter((r) => !r.done);
  const isPay = (r: Row) => r.kind === "income" && num(r.amount) > 0;
  const periods: PayPeriod[] = [];
  let cur: PayPeriod | null = null;
  let bal = start;
  const begin = (pay: Row | null, date: string) => {
    cur = { pay, start: date, end: null, incoming: 0, bills: [], out: 0, savings: 0, left: 0, startBal: bal, low: { bal: Infinity, date }, endBal: bal };
    periods.push(cur);
  };
  for (const r of open) {
    if (isPay(r)) {
      // Two paychecks the same day (or a bonus) fold into one period.
      const c = cur as PayPeriod | null;
      if (!(c?.pay && c.pay.on_date === r.on_date)) {
        if (c) c.end = addDaysISO(r.on_date, -1);
        if (periods.length >= limit) break;
        begin(r, r.on_date);
      }
    } else if (!cur) begin(null, asOf);
    const p = cur as unknown as PayPeriod;
    const amt = num(r.amount);
    if (amt > 0) p.incoming = r2(p.incoming + amt);
    else if (r.kind === "savings") p.savings = r2(p.savings - amt);
    else {
      p.out = r2(p.out - amt);
      p.bills.push(r);
    }
    bal = r.bal;
    p.endBal = bal;
    if (bal < p.low.bal) p.low = { bal, date: r.on_date };
  }
  for (const p of periods) {
    p.left = r2(p.incoming - p.out - p.savings);
    if (p.low.bal === Infinity) p.low = { bal: p.startBal, date: p.start };
  }
  // Drop an empty lead-in.
  return periods.filter((p) => p.pay || p.bills.length || p.savings);
}
