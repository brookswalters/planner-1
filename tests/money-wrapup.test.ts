import { describe, expect, it } from "vitest";
import type { Entry, Recurring, Txn } from "@/lib/money";
import { billsCheck, nextMonthList, paycheckCheck, wrapDue, wrapMonth, wrapUp } from "@/lib/money-wrapup";

let n = 0;
const t = (posted_on: string, description: string, amount: number, category = "Shopping"): Txn => ({
  id: `t${++n}`,
  posted_on,
  description,
  amount,
  category,
  account: "Card",
});
const rec = (p: Partial<Recurring>): Recurring => ({
  id: "r1",
  name: "Car insurance",
  amount: -600,
  kind: "bill",
  freq: "yearly",
  day: null,
  anchor: "2027-03-10",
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
const empty = { budgets: [], recurring: [], goals: [], merchants: [] };

describe("wrapUp", () => {
  const txns = [
    // November
    t("2026-11-01", "Paycheck", 3000, "Income"),
    t("2026-11-03", "Grocer", -400, "Groceries"),
    t("2026-11-05", "Big TV", -900, "Shopping"),
    t("2026-11-07", "Diner", -150, "Dining"),
    t("2026-11-08", "Transfer to savings", -500, "Transfer"),
    t("2026-11-10", "Card payment", -800, "Credit Card Payment"),
    t("2026-11-12", "DraftKings", -50, "Entertainment"),
    t("2026-11-30", "Coffee", -5, "Dining"),
    // October
    t("2026-10-01", "Paycheck", 3000, "Income"),
    t("2026-10-03", "Grocer", -300, "Groceries"),
    t("2026-10-07", "Diner", -100, "Dining"),
    // September
    t("2026-09-03", "Grocer", -500, "Groceries"),
    // August
    t("2026-08-03", "Grocer", -800, "Groceries"),
  ];

  it("totals spending and income, leaving out transfers and payments", () => {
    const w = wrapUp({ txns, ...empty }, "2026-11", "2026-12-02");
    expect(w.spent).toBe(1505);
    expect(w.income).toBe(3000);
    expect(w.net).toBe(1495);
    expect(w.prevSpent).toBe(400);
    expect(w.avg3).toBe(Math.round(((400 + 500 + 800) / 3) * 100) / 100);
    expect(w.complete).toBe(true);
    expect(w.empty).toBe(false);
  });

  it("lists top categories and biggest charges, without sports", () => {
    const w = wrapUp({ txns, ...empty }, "2026-11", "2026-12-02");
    expect(w.top.map((c) => c.category)).toEqual(["Shopping", "Groceries", "Dining"]);
    expect(w.top.find((c) => c.category === "Groceries")!.prev).toBe(300);
    expect(w.biggest.map((x) => x.description)).toEqual(["Big TV", "Grocer", "Diner", "Coffee"]);
  });

  it("flags budgets that went over", () => {
    const budgets = [
      { category: "Groceries", monthly: 300 },
      { category: "Dining", monthly: 200 },
    ];
    const w = wrapUp({ txns, ...empty, budgets }, "2026-11", "2026-12-02");
    expect(w.over).toEqual([{ category: "Groceries", budget: 300, spent: 400, over: 100 }]);
    expect(w.budgetCount).toBe(2);
    expect(w.budgeted).toEqual({ budget: 500, spent: 555 });
  });

  it("finds new subscriptions and price changes in the month", () => {
    const subs = [
      t("2026-09-15", "StreamCo", -10, "Entertainment"),
      t("2026-10-15", "StreamCo", -10, "Entertainment"),
      t("2026-11-15", "StreamCo", -13, "Entertainment"),
      t("2026-10-20", "Newsy", -5, "Subscriptions"),
      t("2026-11-20", "Newsy", -5, "Subscriptions"),
    ];
    const w = wrapUp({ txns: [...txns, ...subs], ...empty }, "2026-11", "2026-12-02");
    expect(w.newSubs.map((s) => s.name)).toContain("Newsy");
    expect(w.priceUps).toEqual([{ name: "StreamCo", from: 10, to: 13, on: "2026-11-15" }]);
  });

  it("says when the month isn't all in yet, and when it's empty", () => {
    const short = txns.filter((x) => x.posted_on < "2026-11-20");
    expect(wrapUp({ txns: short, ...empty }, "2026-11", "2026-12-02").complete).toBe(false);
    expect(wrapUp({ txns, ...empty }, "2026-07", "2026-12-02").empty).toBe(true);
  });

  it("carries the yearly set-aside and the Yearly bills goal", () => {
    const goals = [{ id: "g", name: "Yearly bills", kind: "save" as const, target: 600, saved: 150, target_date: null, per_paycheck: null, note: null }];
    const w = wrapUp({ txns, ...empty, recurring: [rec({})], goals }, "2026-11", "2026-12-02");
    expect(w.yearly.monthly).toBeGreaterThan(0);
    expect(w.yearly.next?.bill.name).toBe("Car insurance");
    expect(w.yearly.goal).toEqual({ saved: 150, target: 600 });
  });
});

describe("wrap-up timing", () => {
  it("opens on last month and shows on Today in the first week", () => {
    expect(wrapMonth("2027-01-03")).toBe("2026-12");
    expect(wrapDue("2026-12-07")).toBe(true);
    expect(wrapDue("2026-12-08")).toBe(false);
  });
});

describe("bills check", () => {
  const e = (p: Partial<Entry>): Entry => ({ id: `e${++n}`, recurring_id: null, account_id: null, on_date: "2026-11-05", name: "Bill", amount: -50, kind: "bill", note: null, done: false, cleared_on: null, settled: false, ...p });
  it("on time, late, missed and still coming, then next month with ranges", () => {
    const power = rec({ id: "r1", name: "Power", amount: 0, amount_low: 80, amount_high: 140, day: 12, freq: "monthly", anchor: null });
    const phone = rec({ id: "r2", name: "Phone", amount: -60, day: 3, autopay: true, freq: "monthly", anchor: null });
    const yearly = rec({ id: "r3", name: "Car tags", amount: -95, freq: "yearly", anchor: "2025-12-20" });
    const income = rec({ id: "r4", name: "Pay", amount: 2000, kind: "income", day: 1, freq: "monthly", anchor: null });
    const entries = [
      e({ name: "Rent", amount: -1200, on_date: "2026-11-01", done: true, cleared_on: "2026-11-01" }),
      e({ name: "Card", kind: "card", amount: -200, on_date: "2026-11-10", done: true, cleared_on: "2026-11-14" }),
      e({ name: "Gym", amount: -30, on_date: "2026-11-15", done: true }),
      e({ name: "Water", amount: -40, on_date: "2026-11-20" }),
      e({ name: "Groceries", kind: "oneoff", amount: -100, on_date: "2026-11-02" }),
      e({ name: "Phone", recurring_id: "r2", amount: -65, on_date: "2026-12-03" }),
    ];
    const b = billsCheck(entries, [power, phone, yearly, income], "2026-11", "2026-12-28");
    expect([b.count, b.onTime, b.paidTotal]).toEqual([4, 2, 1430]);
    expect(b.late.map((l) => [l.name, l.daysLate])).toEqual([["Card", 4]]);
    expect(b.missed.map((l) => l.name)).toEqual(["Water"]);
    expect(b.coming).toEqual([]);
    expect(b.next.map((x) => [x.name, x.due, x.low, x.high])).toEqual([
      ["Phone", "2026-12-03", 65, 65],
      ["Power", "2026-12-12", 80, 140],
      ["Car tags", "2026-12-20", 95, 95],
    ]);
    expect(b.next[0].autopay).toBe(true);
    expect([b.nextLow, b.nextHigh]).toEqual([240, 300]);
  });
  it("this month: unpaid bills still ahead are coming, not missed", () => {
    const b = billsCheck([e({ name: "Water", on_date: "2026-12-30" }), e({ name: "Net", on_date: "2026-12-02" })], [], "2026-12", "2026-12-28");
    expect(b.coming.map((l) => l.name)).toEqual(["Water"]);
    expect(b.missed.map((l) => l.name)).toEqual(["Net"]);
  });
});

describe("paychecks and next month", () => {
  const e = (p: Partial<Entry>): Entry => ({ id: `e${++n}`, recurring_id: null, account_id: null, on_date: "2026-11-05", name: "Bill", amount: -50, kind: "bill", note: null, done: true, cleared_on: null, settled: false, ...p });
  const entries = [
    e({ name: "Phone", amount: -60, on_date: "2026-11-02" }),
    e({ name: "Pay", kind: "income", amount: 1500, on_date: "2026-11-06" }),
    e({ name: "Rent", amount: -1200, on_date: "2026-11-07" }),
    e({ name: "Power", recurring_id: "rp", amount: -150, on_date: "2026-11-12" }),
    e({ name: "Savings", kind: "savings", amount: -200, on_date: "2026-11-13" }),
    e({ name: "Pay", kind: "income", amount: 1500, on_date: "2026-11-20" }),
    e({ name: "Bonus", kind: "income", amount: 300, on_date: "2026-11-20" }),
    e({ name: "Card", kind: "card", amount: -500, on_date: "2026-11-25", done: false }),
    e({ name: "Power", recurring_id: "rp", amount: -110, on_date: "2026-10-12" }),
  ];
  it("splits the month at each paycheck and counts what was left", () => {
    const p = paycheckCheck(entries, "2026-11", "2026-12-28");
    expect(p.paychecks.map((x) => [x.date, x.amount, x.out, x.savings, x.left, x.end, x.unpaid])).toEqual([
      ["2026-11-06", 1500, 1350, 200, -50, "2026-11-19", 0],
      ["2026-11-20", 1800, 500, 0, 1300, "2026-11-30", 1],
    ]);
    expect(p.short).toBe(1);
    expect(p.leadIn).toEqual({ count: 1, out: 60 });
  });
  it("lists budgets over twice, bills that went up, a category above usual, autopay and a short paycheck", () => {
    const txns = [
      ...["2026-08", "2026-09", "2026-10"].flatMap((m) => [t(`${m}-04`, "Grocer", -300, "Groceries"), t(`${m}-05`, "Diner", -100, "Dining")]),
      t("2026-10-08", "Grocer", -200, "Groceries"),
      t("2026-11-04", "Grocer", -560, "Groceries"),
      t("2026-11-05", "Diner", -260, "Dining"),
      t("2026-11-06", "Online deposit", -500, "Gambling"),
    ];
    const card = rec({ id: "rc", name: "Card", kind: "card", amount: -500, freq: "monthly", day: 25, anchor: null });
    const list = nextMonthList({ txns, budgets: [{ category: "Groceries", monthly: 450 }], recurring: [card], entries: entries.map((x) => (x.name === "Card" ? { ...x, recurring_id: "rc" } : x)) }, "2026-11", "2026-12-28");
    expect(list.map((x) => x.kind)).toEqual(["budget", "bill", "category", "autopay", "paycheck"]);
    expect(list[0]).toMatchObject({ category: "Groceries", spent: 560, prevSpent: 500, suggest: 530 });
    expect(list[1]).toMatchObject({ name: "Power", from: 110, to: 150 });
    expect(list[2]).toMatchObject({ category: "Dining", spent: 260, avg: 100 });
    expect(list[3]).toMatchObject({ name: "Card", late: false });
  });
});
