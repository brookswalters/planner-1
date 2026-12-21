// Card statements read from a screenshot or PDF you pick: checks what Claude returned and turns it into
// rows for the normal import review (duplicates, your category rules). Pure; used on the server and device.
import { NOT_SPENDING } from "./money";

export const STATEMENT_CATEGORIES = [
  "Groceries",
  "Dining & Drinks",
  "Shopping",
  "Gas",
  "Auto & Transport",
  "Travel",
  "Entertainment",
  "Subscriptions",
  "Bills & Utilities",
  "Health & Wellness",
  "Fees",
  "Other",
] as const;

export type StatementLine = { date: string; description: string; amount: number; kind: "charge" | "credit" | "payment" | "fee" | "interest"; category: string };
export type Statement = {
  card: string | null;
  last4: string | null;
  period_end: string | null;
  balance: number | null;
  min_due: number | null;
  due_date: string | null;
  lines: StatementLine[];
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const date = (v: unknown) => (typeof v === "string" && ISO.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);
const money = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 10_000_000 ? Math.round(v * 100) / 100 : null);

/** Keep what makes sense: real dates (not after the statement or today), non-zero amounts, known kinds. */
export function validateStatement(x: unknown, today: string): Statement | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const periodEnd = date(o.period_end);
  const latest = periodEnd && periodEnd < today ? periodEnd : today;
  const lines: StatementLine[] = [];
  for (const l of Array.isArray(o.transactions) ? o.transactions.slice(0, 1000) : []) {
    if (!l || typeof l !== "object") continue;
    const r = l as Record<string, unknown>;
    const d = date(r.date);
    const amt = money(r.amount);
    const desc = typeof r.description === "string" ? r.description.trim().slice(0, 200) : "";
    if (!d || d > latest || !amt || !desc) continue;
    const kind = (["charge", "credit", "payment", "fee", "interest"] as const).find((k) => k === r.kind) ?? "charge";
    const category = kind === "payment" ? "Credit Card Payment" : kind === "fee" || kind === "interest" ? "Fees" : (STATEMENT_CATEGORIES.find((c) => c === r.category) ?? "Other");
    lines.push({ date: d, description: desc, amount: Math.abs(amt), kind, category });
  }
  const last4 = typeof o.last4 === "string" ? o.last4.replace(/\D/g, "").slice(-4) || null : null;
  return {
    card: typeof o.card === "string" && o.card.trim() ? o.card.trim().slice(0, 60) : null,
    last4,
    period_end: periodEnd,
    balance: money(o.balance),
    min_due: money(o.min_due),
    due_date: date(o.due_date),
    lines,
  };
}

/** Spending is negative: charges, fees and interest go out; credits (refunds) and payments come in. */
export const signed = (l: StatementLine) => (l.kind === "credit" || l.kind === "payment" ? l.amount : -l.amount);

/**
 * The account name to file these under: the one your imports already use for this card (by last 4),
 * so the review spots transactions you already have; otherwise "Card …1234".
 */
export function statementAccount(s: Pick<Statement, "card" | "last4">, known: (string | null)[]) {
  if (s.last4) {
    const counts = new Map<string, number>();
    for (const a of known) if (a && a.includes(s.last4)) counts.set(a, (counts.get(a) ?? 0) + 1);
    const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    if (best) return best[0];
  }
  const name = s.card ?? "Card";
  return s.last4 ? `${name} …${s.last4}` : name;
}

const q = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** As CSV text for the import review (Date, Description, Amount, Category, Account). */
export function statementCsv(s: Statement, account: string) {
  const rows = s.lines.map((l) => [l.date, q(l.description), signed(l).toFixed(2), q(l.category), q(account)].join(","));
  return ["Date,Description,Amount,Category,Account", ...rows].join("\n");
}

/** Charges minus credits on the statement (payments and transfers left out), for a quick check against the paper. */
export function statementSpending(s: Statement) {
  return Math.round(s.lines.filter((l) => !NOT_SPENDING.has(l.category)).reduce((t, l) => t - signed(l), 0) * 100) / 100;
}

// ---- Statement check: what's on the statement vs what's already in Life Hub ----------------------

export type Comparable = { posted_on: string; description: string; amount: number; account?: string | null };

const words = (s: string) => new Set(s.toLowerCase().match(/[a-z]{3,}/g) ?? []);
const daysApart = (a: string, b: string) => Math.abs(Date.parse(a + "T12:00:00Z") - Date.parse(b + "T12:00:00Z")) / 864e5;

/**
 * Pairs statement lines with transactions you already have: same amount to the cent, dated within
 * `days` of each other (Rocket Money and the bank often show different dates and names). Each
 * transaction pairs once; the closest date wins, then the closer name.
 */
export function reconcile(stmt: Comparable[], here: Comparable[], days = 4) {
  const used = new Set<number>();
  const pairs: [number, number][] = [];
  const order = stmt.map((_, i) => i).sort((a, b) => stmt[a].posted_on.localeCompare(stmt[b].posted_on));
  for (const i of order) {
    const s = stmt[i];
    const sw = words(s.description);
    let best = -1;
    let bestScore = Infinity;
    here.forEach((h, j) => {
      if (used.has(j) || Math.abs(Math.abs(h.amount) - Math.abs(s.amount)) > 0.005) return;
      const d = daysApart(s.posted_on, h.posted_on);
      if (d > days) return;
      const hw = words(h.description);
      const shared = [...sw].filter((w) => hw.has(w)).length;
      const score = d - Math.min(shared, 3) * 0.3;
      if (score < bestScore) {
        bestScore = score;
        best = j;
      }
    });
    if (best >= 0) {
      used.add(best);
      pairs.push([i, best]);
    }
  }
  const pairedStmt = new Set(pairs.map((p) => p[0]));
  return {
    pairs,
    missing: stmt.map((_, i) => i).filter((i) => !pairedStmt.has(i)),
    extra: here.map((_, j) => j).filter((j) => !used.has(j)),
  };
}

/** The dates a statement covers: its first transaction through the closing date. */
export function statementPeriod(s: Pick<Statement, "lines" | "period_end">) {
  const ds = s.lines.map((l) => l.date).sort();
  if (!ds.length) return null;
  const end = s.period_end && s.period_end > ds[ds.length - 1] ? s.period_end : ds[ds.length - 1];
  return { start: ds[0], end };
}

/** The full check for one card account: matched, missing from Life Hub, in Life Hub but not on the statement, and purchase totals. */
export function statementCheck<T extends Comparable & { category?: string }>(s: Statement, txns: T[], account: string) {
  const period = statementPeriod(s);
  if (!period) return null;
  const lines = s.lines.map((l) => ({ posted_on: l.date, description: l.description, amount: signed(l), category: l.category }));
  // A few days' slack on both ends for date differences.
  const lo = new Date(Date.parse(period.start + "T12:00:00Z") - 4 * 864e5).toISOString().slice(0, 10);
  const hi = new Date(Date.parse(period.end + "T12:00:00Z") + 4 * 864e5).toISOString().slice(0, 10);
  const pool = txns.filter((t) => (t.account ?? "") === account && t.posted_on >= lo && t.posted_on <= hi);
  const r = reconcile(lines, pool);
  // Extras only count inside the statement's own dates; the slack is for matching.
  const extra = r.extra.map((j) => pool[j]).filter((t) => t.posted_on >= period.start && t.posted_on <= period.end);
  const spend = (xs: { amount: number; category?: string }[]) => Math.round(xs.filter((x) => !NOT_SPENDING.has(x.category ?? "")).reduce((t, x) => t - x.amount, 0) * 100) / 100;
  const inPeriod = pool.filter((t) => t.posted_on >= period.start && t.posted_on <= period.end);
  return {
    period,
    matched: r.pairs.length,
    total: lines.length,
    missing: r.missing.map((i) => lines[i]),
    extra,
    statementSpend: statementSpending(s),
    hereSpend: spend(inPeriod),
    /** Existing transactions that pair with statement line i (for the import review). */
    pairedLines: new Set(r.pairs.map((p) => p[0])),
  };
}
