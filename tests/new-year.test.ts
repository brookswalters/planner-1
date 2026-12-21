import { describe, expect, it } from "vitest";
import type { Habit } from "@/lib/habits";
import type { Recurring, Txn } from "@/lib/money";
import { budgetIdeas, habitReview, idleProjects, oldSomeday, resetDue, resetYear, staleTasks, yearlyCosts, type ResetTask } from "@/lib/new-year";

const TODAY = "2026-12-28";
let n = 0;
const task = (p: Partial<ResetTask>): ResetTask => ({ id: `t${++n}`, title: "x", area: "personal", status: "todo", plan_date: TODAY, created_at: "2026-12-20T15:00:00Z", rollover_count: 0, ...p });
const rec = (p: Partial<Recurring>): Recurring => ({
  id: `r${++n}`, name: "x", amount: -10, kind: "bill", freq: "monthly", day: 1, anchor: null, end_on: null, category: null, autopay: false, share: null, split_with: null, in_forecast: true, account_id: null, active: true, ...p,
});
const txn = (posted_on: string, amount: number, category: string, description = "x"): Txn => ({ posted_on, amount, category, description, account: null });

describe("when the reset shows", () => {
  it("is for next year in December and offered Dec 26 – Jan 14", () => {
    expect(resetYear("2026-12-28")).toBe(2027);
    expect(resetYear("2027-01-05")).toBe(2027);
    expect([resetDue("2026-12-25"), resetDue("2026-12-26"), resetDue("2027-01-14"), resetDue("2027-01-15")]).toEqual([false, true, true, false]);
  });
});

describe("tasks", () => {
  const slipping = task({ title: "slips", rollover_count: 4 });
  const old = task({ title: "old", created_at: "2026-09-01T15:00:00Z" });
  const fresh = task({ title: "fresh" });
  const done = task({ title: "done", status: "done", rollover_count: 9 });
  const petMade = task({ title: "pet", rollover_count: 5, pet_med_id: "m1" });
  const parkedOld = task({ title: "parked old", plan_date: null, created_at: "2026-08-01T15:00:00Z" });
  const parkedNew = task({ title: "parked new", plan_date: null, created_at: "2026-12-01T15:00:00Z" });
  const all = [fresh, slipping, old, done, petMade, parkedOld, parkedNew];

  it("finds slipping and old planned tasks, oldest first, and leaves app-made ones alone", () => {
    expect(staleTasks(all, TODAY).map((t) => t.title)).toEqual(["old", "slips"]);
  });
  it("finds Someday items parked 90+ days", () => {
    expect(oldSomeday(all, TODAY).map((t) => t.title)).toEqual(["parked old"]);
  });
  it("finds projects with nothing open, keeping Notion ones apart", () => {
    const projects = [
      { id: "a", name: "Busy", active: true, notion_page_id: null },
      { id: "b", name: "Idle", active: true, notion_page_id: null },
      { id: "c", name: "Idle Notion", active: true, notion_page_id: "p1" },
      { id: "d", name: "Archived", active: false, notion_page_id: null },
    ];
    const r = idleProjects(projects, [task({ project_id: "a" }), task({ project_id: "b", status: "done" })]);
    expect(r.here.map((p) => p.name)).toEqual(["Idle"]);
    expect(r.notion.map((p) => p.name)).toEqual(["Idle Notion"]);
  });
});

describe("money", () => {
  it("prices bills by the year and leaves private ones out", () => {
    const r = yearlyCosts([
      rec({ name: "Streaming", amount: -15 }),
      rec({ name: "Insurance", amount: -600, freq: "yearly" }),
      rec({ name: "Gym", amount: -40, share: -20 }),
      rec({ name: "Paycheck", amount: 2000, kind: "income" }),
      rec({ name: "DraftKings deposit", amount: -50 }),
      rec({ name: "Old", active: false }),
    ]);
    expect(r.map((x) => [x.bill.name, x.perYear])).toEqual([
      ["Insurance", 600],
      ["Gym", 240],
      ["Streaming", 180],
    ]);
  });

  it("suggests budgets from the last 12 full months", () => {
    const txns = [
      ...Array.from({ length: 12 }, (_, i) => txn(`2026-${String(i + 1).padStart(2, "0")}-05`, -101, "Groceries")),
      txn("2026-12-02", -5000, "Groceries"), // this month: not a full month yet
      txn("2025-11-30", -9999, "Groceries"), // too old
      txn("2026-03-01", -24, "Coffee"), // $2 a month: too small
      txn("2026-03-01", -500, "Transfer"),
      txn("2026-04-01", -1200, "Poker"),
    ];
    const r = budgetIdeas(txns, [{ category: "Coffee", monthly: 30 }], TODAY);
    // 11 months in range here (Jan–Nov 2026) → $101 a month.
    expect(r).toEqual([
      { category: "Groceries", avg: 101, suggest: 105, current: null },
      { category: "Coffee", avg: 2, suggest: 5, current: 30 },
    ]);
  });
});

describe("habits", () => {
  it("lists active habits, weakest first", () => {
    const h = (id: string, active = true): Habit => ({ id, name: id, emoji: null, days: [0, 1, 2, 3, 4, 5, 6], target: 1, active, sort: 0 });
    const checks = Array.from({ length: 80 }, (_, i) => ({ habit_id: "strong", day: `2026-${i < 30 ? "10" : i < 60 ? "11" : "12"}-${String((i % 28) + 1).padStart(2, "0")}`, count: 1 }));
    const r = habitReview([h("strong"), h("weak"), h("off", false)], checks, TODAY);
    expect(r.map((x) => x.habit.id)).toEqual(["weak", "strong"]);
    expect(r[0].pct).toBe(0);
  });
});

describe("missing dates", () => {
  it("doesn't trip on a task without created_at", () => {
    const t = task({ title: "no date", rollover_count: 3, created_at: null });
    expect(staleTasks([t, task({ title: "old", created_at: "2026-01-01T15:00:00Z" })], TODAY).map((x) => x.title)).toEqual(["no date", "old"]);
    expect(oldSomeday([task({ plan_date: null, created_at: null })], TODAY)).toEqual([]);
  });
});
