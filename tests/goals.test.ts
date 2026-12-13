import { describe, expect, it } from "vitest";
import { goalStats } from "@/lib/goals";
import type { Goal, GoalCheckin } from "@/lib/types";

const goal: Goal = {
  id: "g1",
  user_id: "u",
  name: "No betting",
  kind: "quit",
  started_on: "2026-12-01",
  why: null,
  swaps: [],
  money_per_day: 20,
  archived: false,
};
const c = (day: string, kept: boolean): GoalCheckin => ({ goal_id: "g1", user_id: "u", day, kept, note: null });

describe("goalStats", () => {
  it("counts days since start with no slips", () => {
    const s = goalStats(goal, [], "2026-12-12");
    expect(s.dayCount).toBe(11);
    expect(s.daysKept).toBe(11);
    expect(s.savedSoFar).toBe(220);
  });

  it("counts today once checked in as kept", () => {
    expect(goalStats(goal, [c("2026-12-12", true)], "2026-12-12").dayCount).toBe(12);
  });

  it("resets on a slip, no shame, and keeps the best run", () => {
    const s = goalStats(goal, [c("2026-12-08", false)], "2026-12-12");
    expect(s.dayCount).toBe(3); // kept the 9th, 10th, 11th; today not checked in yet
    expect(s.lastSlip).toBe("2026-12-08");
    expect(s.best).toBe(7);
    expect(s.daysKept).toBe(10);
  });

  it("a slip today puts the count at 0", () => {
    const s = goalStats(goal, [c("2026-12-12", false)], "2026-12-12");
    expect(s.dayCount).toBe(0);
    expect(s.todayCheckin?.kept).toBe(false);
  });
});
