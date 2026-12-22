import { describe, expect, it } from "vitest";
import { accountPayoff, billFinished, planGroup, type Recurring } from "@/lib/money";

const bill = (o: Partial<Recurring>): Recurring =>
  ({ id: "b", name: "Plan", amount: -100, kind: "bill", freq: "monthly", day: 11, anchor: null, end_on: null, account_id: "p", active: true, in_forecast: true, share: null, ...o }) as Recurring;

describe("shared plans", () => {
  const rs = [bill({ id: "a", amount: -135.7 }), bill({ id: "b", amount: -100.2 }), bill({ id: "c", account_id: "x" })];
  it("groups the bills that pay one account", () => {
    const g = planGroup(rs, "p");
    expect(g.bills.map((b) => b.id)).toEqual(["a", "b"]);
    expect(g.perMonth).toBe(235.9);
  });
  it("estimates payoff from every payment", () => {
    const p = accountPayoff(rs, { id: "p", balance: 1000 }, "2026-12-22")!;
    expect(p.payments).toBe(5);
    expect(p.last).toBe("2027-05-11");
  });
  it("one bill uses its own schedule", () => {
    expect(accountPayoff(rs, { id: "x", balance: 250 }, "2026-12-22")!.payments).toBe(3);
  });
});

describe("billFinished", () => {
  const accts = [
    { id: "p", kind: "plan" as const, balance: 0 },
    { id: "q", kind: "plan" as const, balance: 50 },
    { id: "k", kind: "card" as const, balance: 0 },
  ];
  it("past its end date", () => expect(billFinished(bill({ end_on: "2026-12-01", account_id: null }), accts, "2026-12-22")).toBe("ended"));
  it("plan at zero", () => expect(billFinished(bill({ account_id: "p" }), accts, "2026-12-22")).toBe("paid"));
  it("still going", () => {
    expect(billFinished(bill({ account_id: "q", end_on: "2027-01-01" }), accts, "2026-12-22")).toBeNull();
    expect(billFinished(bill({ account_id: "k" }), accts, "2026-12-22")).toBeNull();
  });
  it("ends today is still going", () => expect(billFinished(bill({ end_on: "2026-12-22", account_id: null }), accts, "2026-12-22")).toBeNull());
});
