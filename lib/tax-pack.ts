// Money → Tax pack (pure): a year's income, tax-related spending, categories and a forms checklist.
// Worked out on your device from your own imports; never sent to Claude. Not tax advice.
import { NOT_SPENDING, num, type Account, type Recurring, type Txn } from "./money";
import { merchantKey } from "./money-merchants";
import { isPrivateCharge } from "./sports";

export type TaxGroupId = "charity" | "medical" | "education" | "childcare" | "work" | "taxes" | "home" | "student_loan";
export const TAX_GROUPS: { id: TaxGroupId; label: string; match: RegExp; hint: string }[] = [
  { id: "charity", label: "Charitable giving", match: /charit|donat|church|tithe|nonprofit/i, hint: "Keep receipts for any gift of $250 or more." },
  { id: "medical", label: "Medical & dental", match: /medical|doctor|dental|dentist|pharmac|vision|hospital|clinic|prescript|therap/i, hint: "Counts only above a share of your income, and only if you itemize." },
  { id: "education", label: "Education", match: /education|tuition|school|college|books & supplies/i, hint: "Tuition goes with a 1098-T from the school." },
  { id: "childcare", label: "Childcare", match: /child ?care|daycare|babysit/i, hint: "The provider's name and tax ID go on the return." },
  { id: "work", label: "Work & business", match: /business|work expense|office/i, hint: "Usually only if you're self-employed or have a side business." },
  { id: "taxes", label: "Taxes paid", match: /^tax|\btaxes\b|irs|property tax/i, hint: "Estimated payments, last year's balance due, property tax." },
  { id: "home", label: "Home", match: /mortgage|home ?owner|hoa/i, hint: "Mortgage interest comes on a 1098 from the lender." },
  { id: "student_loan", label: "Student loan", match: /student loan/i, hint: "Only the interest counts; it's on the 1098-E." },
];

/** Your saved picks (category lists per group) win; groups you haven't touched use the defaults. */
export function groupCategories(categories: string[], saved: Partial<Record<TaxGroupId, string[]>>) {
  const out = {} as Record<TaxGroupId, string[]>;
  for (const g of TAX_GROUPS) out[g.id] = saved[g.id] ?? categories.filter((c) => g.match.test(c));
  return out;
}

/** Jan–Apr is tax season for the year before; after that, this year. */
export const taxYear = (today: string) => (+today.slice(5, 7) <= 4 ? +today.slice(0, 4) - 1 : +today.slice(0, 4));

const r2 = (n: number) => Math.round(n * 100) / 100;

export type TaxInput = {
  txns: Txn[]; // the year's transactions
  accounts: Account[];
  recurring: Recurring[];
  saved: Partial<Record<TaxGroupId, string[]>>;
};

/** The deposit's description up to "payroll" (drops the employee name and IDs banks add after it). */
const payerName = (d: string) => {
  const m = d.match(/^(.*?\bpayroll\b)/i);
  return (m ? m[1] : d).trim();
};

/** Who paid a deposit: the merchant key, cut after "payroll" so one employer's deposits stay together. */
export function payerKey(description: string) {
  const k = merchantKey(description) || description.toLowerCase();
  const i = k.indexOf("payroll");
  return i > 0 ? k.slice(0, i + 7) : k;
}

export function taxPack(d: TaxInput, year: number) {
  const betting = new Set(d.accounts.filter((a) => a.kind === "betting").map((a) => a.name));
  const txns = d.txns
    .filter((t) => t.posted_on.startsWith(`${year}-`) && !isPrivateCharge(t, betting))
    .map((t) => ({ ...t, amount: num(t.amount) }))
    .sort((a, b) => a.posted_on.localeCompare(b.posted_on));

  // Income, by who paid it
  const income = txns.filter((t) => t.category === "Income" && t.amount > 0);
  const bySource = new Map<string, { name: string; total: number; count: number }>();
  for (const t of income) {
    const k = payerKey(t.description);
    const s = bySource.get(k) ?? { name: payerName(t.description), total: 0, count: 0 };
    s.total = r2(s.total + t.amount);
    s.count++;
    bySource.set(k, s);
  }
  const sources = [...bySource.values()].sort((a, b) => b.total - a.total);

  // Spending by category (refunds net out)
  const spend = txns.filter((t) => !NOT_SPENDING.has(t.category));
  const byCat = new Map<string, { total: number; count: number }>();
  for (const t of spend) {
    const c = byCat.get(t.category) ?? { total: 0, count: 0 };
    c.total = r2(c.total - t.amount);
    c.count++;
    byCat.set(t.category, c);
  }
  const categories = [...byCat.entries()].map(([category, v]) => ({ category, ...v })).filter((c) => c.total !== 0).sort((a, b) => b.total - a.total);

  const picks = groupCategories([...new Set(txns.map((t) => t.category))].sort(), d.saved);
  const groupOf = new Map<string, TaxGroupId>();
  for (const g of TAX_GROUPS) for (const c of picks[g.id]) if (!groupOf.has(c)) groupOf.set(c, g.id);
  const groups = TAX_GROUPS.map((g) => {
    const items = spend.filter((t) => groupOf.get(t.category) === g.id);
    return { ...g, categories: picks[g.id], items, total: r2(-items.reduce((s, t) => s + t.amount, 0)) || 0 };
  });

  const yearly = d.recurring
    .filter((r) => r.freq === "yearly" && r.amount < 0 && !isPrivateCharge({ description: r.name, category: r.category ?? "", account: null }))
    .map((r) => ({ name: r.name, amount: Math.abs(num(r.share ?? r.amount)) }))
    .sort((a, b) => b.amount - a.amount);

  const first = txns[0]?.posted_on ?? null;
  const last = txns[txns.length - 1]?.posted_on ?? null;

  return {
    year,
    income: { total: r2(income.reduce((s, t) => s + t.amount, 0)), sources },
    spent: r2(categories.reduce((s, c) => s + c.total, 0)),
    categories,
    groups,
    groupOf,
    yearly,
    forms: formsFor(sources, d.accounts, groups),
    txns,
    first,
    last,
    // Imports that start after mid-January or stop before mid-December probably miss part of the year.
    partial: !first || first > `${year}-01-15` || !last || last < `${year}-12-15`,
  };
}
export type TaxPack = ReturnType<typeof taxPack>;

/** What to gather, from where your money came from and the accounts you keep. Keys are stable for the ticks. */
export function formsFor(sources: { name: string; total: number; count: number }[], accounts: Account[], groups: { id: TaxGroupId; total: number }[]) {
  const out: { key: string; label: string }[] = [];
  for (const s of sources.filter((s) => s.count >= 2 || s.total >= 600).slice(0, 8)) out.push({ key: `w2:${payerKey(s.name)}`, label: `W-2 or 1099 from ${s.name}` });
  for (const a of accounts.filter((a) => !a.archived && a.kind !== "betting")) {
    if (a.kind === "savings") out.push({ key: `int:${a.id}`, label: `1099-INT for interest from ${a.name}` });
    if (a.kind === "plan") out.push({ key: `plan:${a.id}`, label: `1099-R, 1099-B or 5498 from ${a.name} (retirement, brokerage or HSA)` });
    if (a.kind === "loan") out.push({ key: `loan:${a.id}`, label: /student/i.test(a.name) ? `1098-E (student loan interest) from ${a.name}` : `1098 (interest paid) from ${a.name}` });
  }
  const has = (id: TaxGroupId) => groups.some((g) => g.id === id && g.total > 0);
  if (has("charity")) out.push({ key: "charity", label: "Donation receipts (needed for any gift of $250 or more)" });
  if (has("medical")) out.push({ key: "medical", label: "Medical and dental bills (if you'll itemize)" });
  if (has("education")) out.push({ key: "education", label: "1098-T from the school" });
  if (has("childcare")) out.push({ key: "childcare", label: "Childcare provider's name, address and tax ID" });
  out.push({ key: "last-return", label: "Last year's return (for your AGI and carryovers)" });
  return out;
}

/** CSV cell: text that a spreadsheet would run as a formula gets a leading quote; commas and quotes are escaped. */
const cell = (v: string | number) => {
  const s = typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** One row per transaction, with its tax group, for a spreadsheet or whoever does your taxes. */
export function taxCsv(p: TaxPack) {
  const label = new Map(TAX_GROUPS.map((g) => [g.id, g.label]));
  const rows: (string | number)[][] = [["Date", "Description", "Category", "Account", "Amount", "Tax group"]];
  for (const t of p.txns) rows.push([t.posted_on, t.description, t.category, t.account ?? "", r2(t.amount), label.get(p.groupOf.get(t.category)!) ?? ""]);
  return rows.map((r) => r.map(cell).join(",")).join("\n") + "\n";
}
