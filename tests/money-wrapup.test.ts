import { describe, expect, it } from "vitest";
import type { Recurring, Txn } from "@/lib/money";
import { wrapDue, wrapMonth, wrapUp } from "@/lib/money-wrapup";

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
