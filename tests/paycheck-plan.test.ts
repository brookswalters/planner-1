import { describe, expect, it } from "vitest";
import { forecastRows, payPeriods, type Entry } from "@/lib/money";

let n = 0;
const E = (on_date: string, name: string, amount: number, kind: Entry["kind"] = "bill", o: Partial<Entry> = {}): Entry =>
  ({ id: `e${n++}`, recurring_id: null, account_id: null, on_date, name, amount, kind, note: null, done: false, cleared_on: null, settled: false, created_at: String(n), ...o }) as Entry;

describe("payPeriods", () => {
  const entries = [
    E("2027-01-02", "Rent", -900),
    E("2027-01-06", "Paycheck", 1800, "income"),
    E("2027-01-07", "Savings", -150, "savings"),
    E("2027-01-11", "Card", -1200, "card"),
    E("2027-01-15", "Phone", -60),
    E("2027-01-20", "Paycheck", 1800, "income"),
    E("2027-01-22", "Medical", -80),
    E("2027-01-25", "Old", -50, "bill", { done: true }),
  ];
  const rows = forecastRows(1000, entries);
  const p = payPeriods(1000, "2027-01-01", rows);
  it("a lead-in before the next paycheck, then one per paycheck", () => {
    expect(p.map((x) => [x.pay?.on_date ?? null, x.start, x.end])).toEqual([
      [null, "2027-01-01", "2027-01-05"],
      ["2027-01-06", "2027-01-06", "2027-01-19"],
      ["2027-01-20", "2027-01-20", null],
    ]);
  });
  it("adds up what each covers", () => {
    expect(p[1]).toMatchObject({ incoming: 1800, out: 1260, savings: 150, left: 390 });
    expect(p[1].bills.map((b) => b.name)).toEqual(["Card", "Phone"]);
    expect(p[0]).toMatchObject({ incoming: 0, out: 900, left: -900, startBal: 1000, endBal: 100 });
  });
  it("lowest point is after the paycheck lands", () => {
    expect(p[1].low).toEqual({ bal: 490, date: "2027-01-15" });
    expect(p[2].low.bal).toBe(2210);
  });
  it("skips paid rows and limits the count", () => {
    expect(p[2].bills.map((b) => b.name)).toEqual(["Medical"]);
    expect(payPeriods(1000, "2027-01-01", rows, 2)).toHaveLength(2);
  });
  it("two paychecks on one day are one period", () => {
    const r = forecastRows(0, [E("2027-02-01", "Pay A", 1000, "income"), E("2027-02-01", "Pay B", 500, "income"), E("2027-02-03", "Rent", -900)]);
    const q = payPeriods(0, "2027-01-31", r);
    expect(q).toHaveLength(1);
    expect(q[0]).toMatchObject({ incoming: 1500, out: 900, left: 600 });
  });
});
