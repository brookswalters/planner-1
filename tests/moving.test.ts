import { describe, expect, it } from "vitest";
import { STEPS, countdown, currentMove, daysBeforeFor, dueOn, groupSteps, moveProgress, starterItems, todaySteps, type Move, type MoveItem } from "@/lib/moving";

const move: Move = { id: "m", scope: "s", created_by: "me", name: "Our move", move_on: "2027-06-01", listing_id: null, done: false, created_at: "" };
let k = 0;
const I = (o: Partial<MoveItem>): MoveItem =>
  ({ id: `i${k++}`, move_id: "m", kind: "step", title: "Step", days_before: 0, who: null, amount: null, note: null, done: false, done_by: null, sort: 0, created_at: "", ...o }) as MoveItem;

describe("starter items", () => {
  const rows = starterItems("m", { rooms: ["Office", "Kitchen"], deposit: 500, firstMonth: 1545, petFee: 300 });
  it("has every list, same keys on every row", () => {
    const keys = new Set(rows.map((r) => Object.keys(r).sort().join(",")));
    expect(keys.size).toBe(1);
    expect(rows.filter((r) => r.kind === "step")).toHaveLength(STEPS.length);
    expect(rows.filter((r) => r.kind === "address").length).toBeGreaterThan(10);
  });
  it("your rooms first, no repeats", () => {
    expect(rows.filter((r) => r.kind === "pack").map((r) => r.title).slice(0, 3)).toEqual(["Office", "Kitchen", "Bedroom"]);
  });
  it("budget picks up the listing's numbers", () => {
    const c = Object.fromEntries(rows.filter((r) => r.kind === "cost").map((r) => [r.title, r.amount]));
    expect([c["Security deposit"], c["First month's rent"], c["Pet deposit or fee"], c["Movers or truck"]]).toEqual([500, 1545, 300, null]);
  });
});

describe("dates", () => {
  it("due counts back from move day", () => {
    expect(dueOn(move, { days_before: 60 })).toBe("2027-04-02");
    expect(dueOn(move, { days_before: -7 })).toBe("2027-06-08");
    expect(daysBeforeFor(move, "2027-05-25")).toBe(7);
  });
  it("groups", () => {
    const items = [I({ days_before: 60 }), I({ days_before: 50 }), I({ days_before: 20 }), I({ days_before: -3 }), I({ days_before: 45, done: true })];
    const g = groupSteps(move, items, "2027-04-10");
    expect(g.map((x) => [x.id, x.items.length])).toEqual([["late", 1], ["week", 1], ["soon", 1], ["after", 1], ["done", 1]]);
  });
  it("today: due within a week, mine or either", () => {
    const items = [I({ days_before: 55 }), I({ days_before: 52, who: "them" }), I({ days_before: 53, who: "me" }), I({ days_before: 20 }), I({ days_before: 58, done: true })];
    expect(todaySteps(move, items, "2027-04-05", "me").map((x) => x.due)).toEqual(["2027-04-07", "2027-04-09"]);
  });
  it("progress and budget", () => {
    const p = moveProgress(move, [I({}), I({ done: true }), I({ kind: "cost", amount: 500, done: true }), I({ kind: "cost", amount: 1200 }), I({ kind: "pack", done: true })], "2027-05-30");
    expect(p).toMatchObject({ days: 2, steps: { done: 1, total: 2 }, budget: 1700, paid: 500, packed: { done: 1, total: 1 } });
  });
  it("current move and countdown", () => {
    expect(currentMove([{ ...move, id: "a", move_on: "2027-09-01" }, { ...move, id: "b" }, { ...move, id: "c", move_on: "2027-01-01", done: true }])?.id).toBe("b");
    expect([countdown(0), countdown(1), countdown(12), countdown(-3)]).toEqual(["today", "tomorrow", "in 12 days", "3 days ago"]);
  });
});
