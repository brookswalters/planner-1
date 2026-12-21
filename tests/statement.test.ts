import { describe, expect, it } from "vitest";
import { parseTransactionsCsv } from "@/lib/money";
import { signed, statementAccount, statementCsv, statementSpending, validateStatement } from "@/lib/statement";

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
