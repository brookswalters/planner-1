import { describe, expect, it } from "vitest";
import type { Account, Recurring, Txn } from "@/lib/money";
import { formsFor, groupCategories, taxCsv, taxPack, taxYear } from "@/lib/tax-pack";

let n = 0;
const t = (posted_on: string, description: string, amount: number, category: string, account: string | null = "Checking"): Txn => ({ id: `t${++n}`, posted_on, description, amount, category, account });
const acct = (p: Partial<Account>): Account => ({ id: "a", name: "x", kind: "checking", balance: 0, as_of: null, due_day: null, credit_limit: null, apr: null, promo_apr_ends: null, note: null, sort: 0, archived: false, ...p }) as Account;
const rec = (p: Partial<Recurring>): Recurring => ({
  id: "r", name: "x", amount: -100, kind: "bill", freq: "yearly", day: null, anchor: null, end_on: null, category: null, autopay: false, share: null, split_with: null, in_forecast: true, account_id: null, active: true, ...p,
});

const txns = [
  t("2026-01-02", "ACME PAYROLL", 2000, "Income"),
  t("2026-01-16", "ACME PAYROLL", 2000, "Income"),
  t("2026-03-01", "Side gig", 300, "Income"),
  t("2026-02-10", "Red Cross", -150, "Charitable Donations"),
  t("2026-04-11", "Clinic copay", -40, "Medical"),
  t("2026-04-12", "Pharmacy", -15.5, "Medical"),
  t("2026-04-20", "Pharmacy refund", 5.5, "Medical"),
  t("2026-05-01", "Grocer", -200, "Groceries"),
  t("2026-05-02", "Transfer to savings", -500, "Transfer"),
  t("2026-06-01", "DRAFTKINGS", -75, "Entertainment"),
  t("2026-06-02", "Card room", -60, "Poker"),
  t("2026-06-03", "Deposit", -40, "Other", "Book Account"),
  t("2025-12-31", "Last year", -999, "Groceries"),
  t("2026-12-20", "Grocer", -100, "Groceries"),
];
const accounts = [
  acct({ id: "s", name: "High Yield", kind: "savings" }),
  acct({ id: "l", name: "Student Loan Co", kind: "loan" }),
  acct({ id: "p", name: "401k", kind: "plan" }),
  acct({ id: "b", name: "Book Account", kind: "betting" }),
];

describe("tax pack", () => {
  const p = taxPack({ txns, accounts, recurring: [rec({ name: "Car registration", amount: -120 }), rec({ name: "Gym", freq: "monthly" })], saved: {} }, 2026);

  it("opens on last year during tax season", () => {
    expect(taxYear("2027-03-10")).toBe(2026);
    expect(taxYear("2026-12-21")).toBe(2026);
  });

  it("totals income by who paid it", () => {
    expect(p.income.total).toBe(4300);
    expect(p.income.sources[0]).toEqual({ name: "ACME PAYROLL", total: 4000, count: 2 });
  });

  it("groups possible deductions from categories, with refunds netted", () => {
    const g = Object.fromEntries(p.groups.map((x) => [x.id, x]));
    expect(g.charity.total).toBe(150);
    expect(g.medical.total).toBe(50);
    expect(g.medical.items).toHaveLength(3);
    expect(g.education.total).toBe(0);
  });

  it("leaves sportsbooks, poker and betting accounts out of everything", () => {
    const cats = p.categories.map((c) => c.category);
    expect(cats).not.toContain("Poker");
    expect(cats).not.toContain("Entertainment");
    expect(cats).not.toContain("Other");
    expect(p.txns.some((x) => /draftkings|card room/i.test(x.description))).toBe(false);
    expect(taxCsv(p)).not.toMatch(/DRAFTKINGS|Poker|Book Account/);
    expect(p.forms.some((f) => /Book Account/.test(f.label))).toBe(false);
  });

  it("keeps to the year and spots a partial import", () => {
    expect(p.txns.every((x) => x.posted_on.startsWith("2026-"))).toBe(true);
    expect(p.spent).toBe(150 + 50 + 300);
    expect(p.partial).toBe(false);
    const part = taxPack({ txns: txns.filter((x) => x.posted_on >= "2026-04-01"), accounts, recurring: [], saved: {} }, 2026);
    expect(part.partial).toBe(true);
  });

  it("lists yearly bills only", () => {
    expect(p.yearly).toEqual([{ name: "Car registration", amount: 120 }]);
  });

  it("builds the forms list from income and accounts", () => {
    const labels = p.forms.map((f) => f.label);
    expect(labels).toContain("W-2 or 1099 from ACME PAYROLL");
    expect(labels.some((l) => l.startsWith("W-2 or 1099 from Side gig"))).toBe(false); // one small deposit
    expect(labels).toContain("1099-INT for interest from High Yield");
    expect(labels).toContain("1098-E (student loan interest) from Student Loan Co");
    expect(labels.some((l) => l.includes("401k"))).toBe(true);
    expect(labels.some((l) => l.startsWith("Donation receipts"))).toBe(true);
    expect(formsFor([], [], []).map((f) => f.key)).toEqual(["last-return"]);
  });

  it("uses your category picks over the defaults", () => {
    expect(groupCategories(["Medical", "Health & Gym"], {}).medical).toEqual(["Medical"]);
    const mine = taxPack({ txns, accounts, recurring: [], saved: { medical: ["Medical", "Groceries"] } }, 2026);
    expect(mine.groups.find((g) => g.id === "medical")!.total).toBe(350);
  });

  it("writes a CSV that spreadsheets won't run as formulas", () => {
    const csv = taxCsv(taxPack({ txns: [t("2026-02-01", '=HYPERLINK("x")', -10, "Medical"), t("2026-02-02", "Shop, Inc", -5, "Shopping")], accounts: [], recurring: [], saved: {} }, 2026));
    const lines = csv.trim().split("\n");
    expect(lines[0]).toBe("Date,Description,Category,Account,Amount,Tax group");
    expect(lines[1]).toBe(`2026-02-01,"'=HYPERLINK(""x"")",Medical,Checking,-10,Medical & dental`);
    expect(lines[2]).toBe('2026-02-02,"Shop, Inc",Shopping,Checking,-5,');
  });
});

describe("income sources", () => {
  it("keeps one employer's payroll together", () => {
    const p = taxPack({ txns: [t("2026-01-02", "BIG CO PAYROLL JANE DOE 123", 1000, "Income"), t("2026-01-16", "Big Co Payroll", 1000, "Income")], accounts: [], recurring: [], saved: {} }, 2026);
    expect(p.income.sources).toEqual([{ name: "BIG CO PAYROLL", total: 2000, count: 2 }]);
  });
});
