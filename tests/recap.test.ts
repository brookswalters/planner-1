import { describe, expect, it } from "vitest";
import { monthRange, recap, type RecapSrc } from "@/lib/recap";

const empty: RecapSrc = {
  tasksDone: [], plans: [], topDone: 0, habits: [], checks: [], workouts: [], focus: [], memories: [], trips: [], media: [],
  games: [], journalDays: 0, wins: 0, txns: [], checkins: [], sleep: [],
};

describe("monthly recap", () => {
  it("knows month lengths", () => {
    expect(monthRange("2027-02")).toEqual({ from: "2027-02-01", to: "2027-02-28", days: 28 });
    expect(monthRange("2028-02").days).toBe(29);
  });
  it("adds up a month, up to today for the current one", () => {
    const r = recap(
      {
        ...empty,
        tasksDone: [{ area: "work", completed_at: "" }, { area: "work", completed_at: "" }, { area: "home", completed_at: "" }],
        habits: [{ id: "h", name: "Read", emoji: null, days: [0, 1, 2, 3, 4, 5, 6], target: 1, active: true, sort: 0 }],
        checks: [1, 2, 3, 5].map((d) => ({ habit_id: "h", day: `2026-12-0${d}`, count: 1 })),
        workouts: [{ day: "2026-12-02", minutes: 45 }, { day: "2026-12-02", minutes: 20 }, { day: "2026-12-04", minutes: null }],
        txns: [{ amount: 3000, category: "Paycheck" }, { amount: -120.4, category: "Groceries" }, { amount: -500, category: "Credit card payment" }, { amount: -60, category: null }],
        checkins: [{ mood: 4, energy: 3 }, { mood: 3, energy: null }],
        sleep: [{ sleep_min: 420 }, { sleep_min: 480 }, { sleep_min: null }],
      },
      "2026-12",
      "2026-12-05",
    );
    expect(r.tasks).toEqual({ done: 3, byArea: [["work", 2], ["home", 1]] });
    expect(r.habits).toEqual([{ name: "Read", emoji: null, hit: 4, due: 5, best: 3 }]);
    expect(r.gym).toEqual({ days: 2, workouts: 3, minutes: 65 });
    expect(r.money).toEqual({ in: 3000, out: 180, top: [["Groceries", 120], ["Other", 60]] });
    expect(r.mood).toBe(3.5);
    expect(r.energy).toBe(3);
    expect(r.sleepHours).toBe(7.5);
    expect(r.daysIn).toBe(5);
  });
});

describe("sports charges in the recap", () => {
  it("count in money out but are never named in the spending list", () => {
    const r = recap(
      { ...empty, txns: [{ amount: -50, category: "Entertainment", description: "DRAFTKINGS" }, { amount: -30, category: "Gambling", description: "x" }, { amount: -20, category: "Dining", description: "Diner" }] },
      "2026-12",
      "2026-12-05",
    );
    expect(r.money.out).toBe(100);
    expect(r.money.top).toEqual([["Dining", 20]]);
  });
});
