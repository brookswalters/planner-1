import { describe, expect, it } from "vitest";
import {
  budgetLines,
  datesInMonth,
  fillMonth,
  fillMonthOptions,
  forecastRows,
  forecastStats,
  grossSpent,
  incomeVsSpending,
  lowPoint,
  moneyWeek,
  netWorth,
  parseCsv,
  parseTransactionsCsv,
  type Account,
  type Entry,
  type Recurring,
} from "@/lib/money";

const entry = (p: Partial<Entry>): Entry => ({
  id: Math.random().toString(36).slice(2),
  recurring_id: null,
  account_id: null,
  on_date: "2026-12-15",
  name: "x",
  amount: 0,
  kind: "bill",
  note: null,
  done: false,
  cleared_on: null,
  settled: false,
  ...p,
});
const rec = (p: Partial<Recurring>): Recurring => ({
  id: Math.random().toString(36).slice(2),
  name: "x",
  amount: -10,
  kind: "bill",
  freq: "monthly",
  day: 1,
  anchor: null,
  end_on: null,
  category: null,
  autopay: false,
  share: null,
  split_with: null,
  in_forecast: true,
  account_id: null,
  active: true,
  ...p,
});

describe("forecast", () => {
  it("matches the Money Forecast app: running balance, low point vs cushion, savings, still to clear", () => {
    const entries = [
      entry({ on_date: "2026-12-15", amount: -350, name: "Car" }),
      entry({ on_date: "2026-12-23", amount: 1500, kind: "income", name: "Paycheck" }),
      entry({ on_date: "2026-12-24", amount: -150, kind: "savings", name: "Savings" }),
      entry({ on_date: "2026-12-19", amount: -280, name: "Student loan", done: true }),
      entry({ on_date: "2026-12-11", amount: -5, settled: true, done: true }), // cleared and settled: off the list
    ];
    const rows = forecastRows(3000, entries);
    expect(rows.map((r) => r.name)).toEqual(["Car", "Student loan", "Paycheck", "Savings"]);
    expect(rows.map((r) => r.bal)).toEqual([2650, 2370, 3870, 3720]);
    expect(lowPoint(3000, "2026-12-11", rows)).toEqual({ bal: 2370, date: "2026-12-19" });
    const s = forecastStats(rows);
    expect(s.toSavings).toBe(150);
    expect(s.left).toBe(3);
    expect(s.end?.bal).toBe(3720);
  });

  it("monthly dates clamp to short months and respect the end date and as-of", () => {
    expect(datesInMonth({ freq: "monthly", day: 31, anchor: null, end_on: null }, "2027-02", "2027-01-01")).toEqual(["2027-02-28"]);
    expect(datesInMonth({ freq: "monthly", day: 11, anchor: null, end_on: "2027-05-11" }, "2027-06", "2027-01-01")).toEqual([]);
    expect(datesInMonth({ freq: "monthly", day: 11, anchor: "2026-12-12", end_on: null }, "2026-12", "2026-12-01")).toEqual([]); // plan starts in January
    expect(datesInMonth({ freq: "monthly", day: 2, anchor: null, end_on: null }, "2026-12", "2026-12-11")).toEqual([]);
  });

  it("every-2-weeks dates come from the anchor (paycheck Oct 28 -> Dec 9 and Dec 23)", () => {
    expect(datesInMonth({ freq: "biweekly", day: null, anchor: "2026-10-28", end_on: null }, "2026-12", "2026-12-01")).toEqual(["2026-12-09", "2026-12-23"]);
    expect(datesInMonth({ freq: "biweekly", day: null, anchor: "2027-03-03", end_on: null }, "2027-01", "2027-01-01")).toEqual(["2027-01-06", "2027-01-20"]);
  });

  it("fill month skips what's already there (same item or same name that day) and card-only items", () => {
    const rent = rec({ name: "Rent", day: 2, amount: -900 });
    const claude = rec({ name: "Claude", day: 22, amount: -20, in_forecast: false });
    const ab = rec({ name: "Visa payment", day: 3, amount: 0, kind: "card" });
    const pay = rec({ name: "Paycheck", freq: "biweekly", anchor: "2026-10-28", amount: 1500, kind: "income", day: null });
    const existing = [entry({ name: "rent", on_date: "2027-01-02" })];
    const added = fillMonth([rent, claude, ab, pay], existing, "2027-01", "2026-12-11");
    expect(added.map((a) => `${a.on_date} ${a.name} ${a.amount}`)).toEqual(["2027-01-03 Visa payment 0", "2027-01-06 Paycheck 1500", "2027-01-20 Paycheck 1500"]);
    expect(fillMonth([rent], [...existing, ...added.map((a) => entry(a))], "2027-01", "2026-12-11")).toEqual([]);
  });

  it("fill month defaults to the month after the last entry", () => {
    expect(fillMonthOptions("2026-12-11", [entry({ on_date: "2027-01-03" })]).def).toBe("2027-02");
    expect(fillMonthOptions("2026-12-11", []).def).toBe("2027-01");
  });
});

describe("dashboard numbers", () => {
  const txns = [
    { posted_on: "2026-12-02", description: "Venmo", category: "Rent", amount: -900, account: "Checking" },
    { posted_on: "2026-12-01", description: "Target", category: "Shopping", amount: 47.47, account: "Amex" }, // a return
    { posted_on: "2026-12-06", description: "Ross", category: "Shopping", amount: -34.79, account: "Amex" },
    { posted_on: "2026-12-06", description: "Ross", category: "Shopping", amount: -100, account: "Amex" },
    { posted_on: "2026-12-10", description: "Payroll", category: "Income", amount: 1500, account: "Checking" },
    { posted_on: "2026-12-10", description: "To savings", category: "Transfer", amount: -75, account: "Checking" },
    { posted_on: "2026-12-11", description: "Venmo", category: "Sports Betting", amount: -88.93, account: "Checking" },
    { posted_on: "2026-12-01", description: "Poly", category: "Sports Betting", amount: 34.01, account: "Checking" },
    { posted_on: "2026-11-25", description: "Payroll", category: "Income", amount: 1500, account: "Checking" },
    { posted_on: "2026-11-25", description: "Car", category: "Car Payment", amount: -350, account: "Checking" },
  ];

  it("spending vs budget: refunds net out, transfers and pay don't count, unbudgeted categories follow", () => {
    const lines = budgetLines(txns, [{ category: "Rent", monthly: 900 }, { category: "Shopping", monthly: 150 }, { category: "Pets", monthly: 80 }], "2026-12");
    expect(lines).toEqual([
      { category: "Rent", budget: 900, spent: 900 },
      { category: "Shopping", budget: 150, spent: 87.32 },
      { category: "Pets", budget: 80, spent: 0 },
      { category: "Sports Betting", budget: null, spent: 54.92 },
    ]);
  });

  it("income vs spending by month", () => {
    expect(incomeVsSpending(txns)).toEqual([
      { month: "2026-11", income: 1500, spending: 350 },
      { month: "2026-12", income: 1500, spending: 1042.24 },
    ]);
  });

  it("goal spend counts money out only (payouts don't cancel it)", () => {
    expect(grossSpent(txns, "Sports Betting", "2026-12")).toBe(88.93);
    expect(grossSpent(txns, "Sports Betting", "2026-11")).toBe(0);
  });

  it("net worth: cards, plans and loans are owed", () => {
    const a = (kind: Account["kind"], balance: number): Account => ({
      id: kind + balance,
      name: kind,
      kind,
      balance,
      as_of: null,
      due_day: null,
      credit_limit: null,
      apr: null,
      promo_apr_ends: null,
      note: null,
      sort: 0,
      archived: false,
    });
    expect(netWorth([a("checking", 3000), a("card", 800), a("loan", 9000), a("plan", 1200), a("betting", 21)])).toEqual({
      assets: 3021,
      owed: 11000,
      net: -7979,
    });
  });

  it("weekly review: bills due, on time, debt paid", () => {
    const entries = [
      entry({ on_date: "2026-12-15", kind: "bill", amount: -350, done: true, cleared_on: "2026-12-15", account_id: "loan" }),
      entry({ on_date: "2026-12-19", kind: "bill", amount: -280, done: true, cleared_on: "2026-12-21" }),
      entry({ on_date: "2026-12-20", kind: "card", amount: -500, done: false }),
      entry({ on_date: "2026-12-16", kind: "income", amount: 1500, done: true, cleared_on: "2026-12-16" }),
    ];
    const accts = [{ id: "loan", kind: "loan" } as Account];
    expect(moneyWeek(entries, accts, "2026-12-14")).toEqual({ bills_due: 3, bills_on_time: 1, debt_paid: 350 });
  });
});

describe("CSV import", () => {
  it("parses quotes, commas and newlines inside fields", () => {
    expect(parseCsv('a,b\n"x, y","say ""hi""\nthere"\r\n')).toEqual([
      ["a", "b"],
      ["x, y", 'say "hi"\nthere'],
    ]);
  });

  const ROCKET = [
    "Date,Original Date,Account Type,Account Name,Account Number,Institution Name,Name,Custom Name,Amount,Description,Category,Note,Ignored From,Tax Deductible",
    "2026-12-10,2026-12-10,Checking,Everyday Checking,xxxx1111,Big Bank,Acme Payroll,,-1500,PAYROLL,Income,,,",
    "2026-12-07,2026-12-07,Checking,Everyday Checking,xxxx1111,Big Bank,Kwik Trip,,6.02,KWIK TRIP 123,Groceries,,,",
    "2026-12-07,2026-12-07,Checking,Everyday Checking,xxxx1111,Big Bank,Kwik Trip,,6.02,KWIK TRIP 123,Groceries,,,",
    '2026-12-06,2026-12-06,Credit Card,Rewards Card,xxxx2222,Card Co,"Ross Dress For Less, Inc",Ross,34.79,ROSS,Shopping,,,',
    "2026-12-05,2026-12-05,Checking,Everyday Checking,xxxx1111,Big Bank,Transfer,,75,XFER,Transfer,,everything,",
    "12/04/2026,12/04/2026,Checking,Everyday Checking,xxxx1111,Big Bank,Chewy,,50.62,,Pets,,,",
  ].join("\n");

  it("reads a Rocket Money export: spending negative, custom names, account …last4, ignored rows skipped", () => {
    const r = parseTransactionsCsv(ROCKET)!;
    expect(r.format).toBe("rocket");
    expect(r.skipped).toBe(1);
    expect(r.rows.map((t) => [t.posted_on, t.description, t.category, t.amount, t.account])).toEqual([
      ["2026-12-10", "Acme Payroll", "Income", 1500, "Everyday Checking …1111"],
      ["2026-12-07", "Kwik Trip", "Groceries", -6.02, "Everyday Checking …1111"],
      ["2026-12-07", "Kwik Trip", "Groceries", -6.02, "Everyday Checking …1111"],
      ["2026-12-06", "Ross", "Shopping", -34.79, "Rewards Card …2222"],
      ["2026-12-04", "Chewy", "Pets", -50.62, "Everyday Checking …1111"],
    ]);
    // Two identical purchases the same day keep different keys; reading the file again gives the same keys.
    expect(r.rows[1].import_key).not.toBe(r.rows[2].import_key);
    expect(parseTransactionsCsv(ROCKET)!.rows.map((t) => t.import_key)).toEqual(r.rows.map((t) => t.import_key));
    expect(parseTransactionsCsv(ROCKET, { flip: true })!.rows[1].amount).toBe(6.02);
  });

  it("reads a plain date/description/amount CSV as-is", () => {
    const r = parseTransactionsCsv("date,description,category,amount,account\n2026-10-01,Walmart,Groceries,-42.10,Rewards Card …2222\n")!;
    expect(r.format).toBe("simple");
    expect(r.rows[0]).toMatchObject({ posted_on: "2026-10-01", description: "Walmart", amount: -42.1, account: "Rewards Card …2222", source: "csv" });
  });

  it("refuses files without the columns it needs", () => {
    expect(parseTransactionsCsv("foo,bar\n1,2")).toBeNull();
  });
});
