import { describe, expect, it } from "vitest";
import { parseTransactionsCsv } from "@/lib/money";
import { signed, statementAccount, statementCsv, statementSpending, validateStatement, reconcile, statementCheck } from "@/lib/statement";

const today = "2026-12-21";
const raw = {
  card: "Rewards Visa",
  last4: "xx-4321",
  period_end: "2026-12-15",
  balance: 812.4,
  min_due: 35,
  due_date: "2027-01-10",
  transactions: [
    { date: "2026-12-02", description: "Corner Grocery", amount: 54.211, kind: "charge", category: "Groceries" },
    { date: "2026-12-03", description: 'Shop "A", Inc', amount: -20, kind: "credit", category: "Shopping" },
    { date: "2026-12-05", description: "Payment thank you", amount: 500, kind: "payment", category: "Other" },
    { date: "2026-12-14", description: "Interest charge", amount: 3.1, kind: "interest", category: "Other" },
    { date: "2026-12-10", description: "Mystery", amount: 9, kind: "weird", category: "Nope" },
    { date: "2026-12-18", description: "After close", amount: 9, kind: "charge" },
    { date: "2026-13-01", description: "Bad date", amount: 9 },
    { date: "2026-12-04", description: "", amount: 9 },
    { date: "2026-12-04", description: "Zero", amount: 0 },
  ],
};

describe("statement", () => {
  it("keeps valid lines and normalizes kinds and categories", () => {
    const s = validateStatement(raw, today)!;
    expect(s.last4).toBe("4321");
    expect(s.lines.map((l) => l.description)).toEqual(["Corner Grocery", 'Shop "A", Inc', "Payment thank you", "Interest charge", "Mystery"]);
    expect(s.lines[0].amount).toBe(54.21);
    expect(s.lines[2].category).toBe("Credit Card Payment");
    expect(s.lines[3].category).toBe("Fees");
    expect(s.lines[4]).toMatchObject({ kind: "charge", category: "Other" });
    expect(validateStatement("nope", today)).toBeNull();
  });

  it("signs and totals spending without payments", () => {
    const s = validateStatement(raw, today)!;
    expect(s.lines.map(signed)).toEqual([-54.21, 20, 500, -3.1, -9]);
    expect(statementSpending(s)).toBe(46.31);
  });

  it("files under the account your imports already use for that card", () => {
    expect(statementAccount({ card: "Rewards Visa", last4: "4321" }, ["Checking 9999", "Visa Signature (4321)", "Visa Signature (4321)", null])).toBe("Visa Signature (4321)");
    expect(statementAccount({ card: "Rewards Visa", last4: "4321" }, [])).toBe("Rewards Visa …4321");
    expect(statementAccount({ card: null, last4: null }, [])).toBe("Card");
  });

  it("makes CSV the normal import understands", () => {
    const s = validateStatement(raw, today)!;
    const rows = parseTransactionsCsv(statementCsv(s, "Visa, 4321"))!.rows;
    expect(rows.length).toBe(5);
    expect(rows[1]).toMatchObject({ description: 'Shop "A", Inc', amount: 20, account: "Visa, 4321" });
    expect(rows[0]).toMatchObject({ posted_on: "2026-12-02", amount: -54.21, category: "Groceries" });
  });
});

describe("statement check", () => {
  const line = (date: string, description: string, amount: number, kind: "charge" | "credit" | "payment" = "charge", category = "Shopping") => ({ date, description, amount, kind, category });
  const s = {
    card: "Visa",
    last4: "1234",
    period_end: "2026-12-15",
    balance: 300,
    min_due: 25,
    due_date: "2027-01-10",
    lines: [
      line("2026-11-20", "AMAZON MKTPLACE PMTS", 42.1),
      line("2026-11-22", "SQ *COFFEE SHOP", 5.5),
      line("2026-11-25", "SQ *COFFEE SHOP", 5.5),
      line("2026-12-01", "NETFLIX.COM", 15.49, "charge", "Subscriptions"),
      line("2026-12-05", "PAYMENT THANK YOU", 200, "payment", "Credit Card Payment"),
      line("2026-12-10", "TARGET 0123", 61.0),
    ],
  };
  const tx = (posted_on: string, description: string, amount: number, account = "Visa Card", category = "Shopping") => ({ posted_on, description, amount, account, category });

  it("pairs by amount within a few days, closest first, each once", () => {
    const r = reconcile(
      [
        { posted_on: "2026-11-22", description: "SQ *COFFEE", amount: -5.5 },
        { posted_on: "2026-11-25", description: "SQ *COFFEE", amount: -5.5 },
      ],
      [
        { posted_on: "2026-11-26", description: "Coffee Shop", amount: -5.5 },
        { posted_on: "2026-11-23", description: "Coffee Shop", amount: -5.5 },
        { posted_on: "2026-11-10", description: "Coffee Shop", amount: -5.5 },
      ],
    );
    expect(r.pairs).toEqual([
      [0, 1],
      [1, 0],
    ]);
    expect(r.extra).toEqual([2]);
    expect(r.missing).toEqual([]);
  });

  it("prefers the matching name when dates tie", () => {
    const r = reconcile([{ posted_on: "2026-12-01", description: "NETFLIX.COM", amount: -15 }], [
      { posted_on: "2026-12-02", description: "Spotify", amount: -15 },
      { posted_on: "2026-12-02", description: "Netflix", amount: -15 },
    ]);
    expect(r.pairs).toEqual([[0, 1]]);
  });

  it("finds what's missing on each side and compares purchases for that card", () => {
    const txns = [
      tx("2026-11-21", "Amazon", -42.1),
      tx("2026-11-22", "Coffee Shop", -5.5),
      tx("2026-12-02", "Netflix", -15.49, "Visa Card", "Subscriptions"),
      tx("2026-12-05", "Visa payment", 200, "Visa Card", "Credit Card Payment"),
      tx("2026-12-08", "Uber", -18.25),
      tx("2026-12-10", "Target", -61, "Checking"),
      tx("2026-12-30", "Later", -9),
    ];
    const c = statementCheck(s, txns, "Visa Card")!;
    expect(c.period).toEqual({ start: "2026-11-20", end: "2026-12-15" });
    expect(c.matched).toBe(4);
    expect(c.total).toBe(6);
    expect(c.missing.map((m) => m.description)).toEqual(["SQ *COFFEE SHOP", "TARGET 0123"]);
    expect(c.extra.map((t) => t.description)).toEqual(["Uber"]);
    expect(c.statementSpend).toBe(129.59);
    expect(c.hereSpend).toBe(81.34);
    expect([...c.pairedLines].sort()).toEqual([0, 1, 3, 4]);
  });

  it("has nothing to check on an empty statement", () => {
    expect(statementCheck({ ...s, lines: [] }, [], "Visa Card")).toBeNull();
  });
});
