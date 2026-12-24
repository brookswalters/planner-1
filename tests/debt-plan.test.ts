import { describe, expect, it } from "vitest";
import { debtList, minimumFor, simulate, spanLabel, type Debt } from "@/lib/debt";
import type { Account, Recurring } from "@/lib/money";

const D = (o: Partial<Debt>): Debt => ({ id: o.name ?? "d", name: "d", kind: "card", balance: 1000, apr: 0, payment: 100, estimated: false, ...o });

describe("simulate", () => {
  it("no interest, no extra: balance / payment months", () => {
    const r = simulate([D({ name: "A" })], 0, "avalanche", "2027-01-15");
    expect(r.months).toBe(10);
    expect(r.interest).toBe(0);
    expect(r.order[0].month).toBe("2027-10");
  });
  it("interest makes it longer and is counted", () => {
    const r = simulate([D({ name: "A", apr: 24 })], 0, "avalanche", "2027-01-15");
    expect(r.months).toBe(12);
    expect(r.interest).toBeGreaterThan(100);
    expect(r.interest).toBeLessThan(130);
  });
  it("payments that don't cover interest never finish", () => {
    expect(simulate([D({ name: "A", apr: 30, payment: 20 })], 0, "avalanche", "2027-01-15").months).toBeNull();
  });
  it("extra and rollover finish sooner than just the payments", () => {
    const ds = [D({ name: "Small", balance: 300, apr: 10, payment: 30 }), D({ name: "Big", balance: 3000, apr: 25, payment: 90 })];
    const asIs = simulate(ds, 100, "as_is", "2027-01-01");
    const ava = simulate(ds, 100, "avalanche", "2027-01-01");
    const snow = simulate(ds, 100, "snowball", "2027-01-01");
    expect(ava.months!).toBeLessThan(asIs.months!);
    expect(ava.interest).toBeLessThanOrEqual(snow.interest);
    expect(snow.order[0].name).toBe("Small");
    expect(snow.order[0].month! <= ava.order.find((o) => o.name === "Small")!.month!).toBe(true);
  });
});

describe("debt list", () => {
  const acct = (o: Partial<Account>): Account =>
    ({ id: "a", name: "Card", kind: "card", balance: 2000, as_of: null, due_day: null, credit_limit: null, apr: 20, promo_apr_ends: null, note: null, sort: 0, archived: false, ...o }) as Account;
  it("uses the bills that pay it, else an estimated minimum; skips paid-off and non-debt", () => {
    const rec = [{ id: "r", name: "Loan", amount: -150, kind: "bill", freq: "monthly", day: 3, anchor: null, end_on: null, account_id: "loan", active: true, in_forecast: true } as Recurring];
    const list = debtList([acct({}), acct({ id: "loan", name: "Loan", kind: "loan", balance: 5000 }), acct({ id: "z", balance: 0 }), acct({ id: "chk", kind: "checking" })], rec);
    expect(list.map((d) => [d.name, d.payment, d.estimated])).toEqual([
      ["Card", minimumFor(2000, 20), true],
      ["Loan", 150, false],
    ]);
  });
  it("labels", () => {
    expect([spanLabel(0), spanLabel(5), spanLabel(12), spanLabel(27)]).toEqual(["this month", "5 months", "1 year", "2 years 3 months"]);
  });
});
