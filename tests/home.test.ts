import { describe, expect, it } from "vitest";
import {
  STARTER,
  freqLabel,
  nextDue,
  nextWeekday,
  resetPicks,
  spreadWeekdays,
  starterRows,
  turnOf,
  weeklyLoad,
  type UpkeepItem,
} from "@/lib/home";

const T = "2026-12-14"; // a Monday

const item = (p: Partial<UpkeepItem>): UpkeepItem => ({
  id: Math.random().toString(36).slice(2),
  name: "Job",
  category: "cleaning",
  room: null,
  every_n: 1,
  unit: "weeks",
  weekday: null,
  season: null,
  last_done: null,
  next_due: null,
  est_min: 10,
  assignee: "me",
  turn: "me",
  notes: null,
  active: true,
  sort: 0,
  ...p,
});

describe("home", () => {
  it("keeps weekly jobs on their weekday, matching the database", () => {
    const tue = { every_n: 1, unit: "weeks" as const, weekday: 1 };
    expect(nextDue(tue, "2026-12-15")).toBe("2026-12-22"); // on time
    expect(nextDue(tue, "2026-12-16")).toBe("2026-12-22"); // a day late: still Tuesday
    expect(nextDue(tue, "2026-12-14")).toBe("2026-12-22"); // a day early
    expect(nextDue({ every_n: 2, unit: "weeks", weekday: null }, T)).toBe("2026-12-28");
    expect(nextDue({ every_n: 3, unit: "months", weekday: null }, "2026-11-30")).toBe("2027-02-28");
    expect(nextDue({ every_n: 1, unit: "days", weekday: null }, T)).toBe("2026-12-15");
    expect(nextWeekday(T, 0)).toBe(T);
    expect(nextWeekday(T, 6)).toBe("2026-12-20");
  });

  it("labels how often", () => {
    expect(freqLabel({ every_n: 1, unit: "days", weekday: null })).toBe("Every day");
    expect(freqLabel({ every_n: 1, unit: "weeks", weekday: 3 })).toBe("Weekly · Thu");
    expect(freqLabel({ every_n: 2, unit: "weeks", weekday: null })).toBe("Every 2 weeks");
    expect(freqLabel({ every_n: 3, unit: "months", weekday: null })).toBe("Every 3 months");
    expect(freqLabel({ every_n: 12, unit: "months", weekday: null })).toBe("Yearly");
  });

  it("spreads weekly jobs to the lightest days", () => {
    const out = spreadWeekdays([
      item({ name: "bath", weekday: 1, est_min: 25 }),
      item({ name: "a", est_min: 10 }),
      item({ name: "b", est_min: 20 }),
      item({ name: "monthly", unit: "months", est_min: 30 }),
    ]);
    expect(out.find((i) => i.name === "b")!.weekday).toBe(0);
    expect(out.find((i) => i.name === "a")!.weekday).toBe(2);
    expect(out.find((i) => i.name === "monthly")!.weekday).toBeNull();
    expect(weeklyLoad(out)).toEqual([20, 25, 10, 0, 0, 0, 0]);
  });

  it("15-minute reset: most overdue first, only what fits", () => {
    const picks = resetPicks(
      [
        item({ name: "vacuum", next_due: "2026-12-10", est_min: 30 }), // too long for 15
        item({ name: "dust", next_due: "2026-12-11", est_min: 10 }),
        item({ name: "mirrors", next_due: "2026-12-12", est_min: 10 }), // would go over
        item({ name: "counters", next_due: "2026-12-13", est_min: 2 }),
        item({ name: "later", next_due: "2026-12-20", est_min: 2 }), // not due
        item({ name: "filter", category: "upkeep", next_due: "2026-12-01", est_min: 5 }), // not cleaning
      ],
      T,
    );
    expect(picks.map((p) => p.name)).toEqual(["dust", "counters"]);
  });

  it("names a roommate's turn", () => {
    expect(turnOf({ assignee: "rotate", turn: "roommate" }, "Austin")).toBe("Austin");
    expect(turnOf({ assignee: "rotate", turn: "me" }, "Austin")).toBeNull();
    expect(turnOf({ assignee: "roommate", turn: "me" }, null)).toBeNull();
  });

  it("starter rows: weekly on their days, trash on trash night, the rest staggered", () => {
    const rows = starterRows(STARTER, T, { trashDay: 2, roommate: "Austin" });
    const by = (n: string) => rows.find((r) => r.name.startsWith(n))!;
    expect(by("Trash").weekday).toBe(2);
    expect(by("Trash").next_due).toBe("2026-12-16");
    expect(by("Bathroom").next_due).toBe("2026-12-15");
    expect(by("Bathroom").assignee).toBe("rotate");
    expect(by("Change sheets").assignee).toBe("me");
    expect(by("Dishes").next_due).toBe(T);
    expect(by("Fridge").next_due).toBe("2026-12-17");
    expect(by("Microwave").next_due).toBe("2026-12-21");
    expect(by("Clean the gutters").next_due).toBe("2027-10-15");
    expect(rows.every((r) => r.category !== "cleaning" || r.unit !== "weeks" || r.weekday !== null)).toBe(true);
    const load = weeklyLoad(rows);
    expect(Math.max(...load)).toBeLessThanOrEqual(30);
    expect(starterRows(STARTER, T, { trashDay: 0, roommate: null }).every((r) => r.assignee === "me")).toBe(true);
  });
});
