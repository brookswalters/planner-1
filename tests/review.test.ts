import { describe, expect, it } from "vitest";
import {
  cleanPriorities,
  computeMetrics,
  metricsForPrompt,
  MetricsSchema,
  planStreak,
  rolledOutOf,
  weekToReview,
  withoutMoney,
} from "@/lib/review";
import { ctToISO } from "@/lib/time";

// Week of Mon 2026-12-07 … Sun 2026-12-13.
const WS = "2026-12-07";
const done = (id: string, day: string, area = "personal", plan: string | null = day) => ({
  id,
  status: "done",
  area,
  plan_date: plan,
  completed_at: ctToISO(day, 12 * 60),
});
const open = (id: string, plan: string, area = "personal") => ({ id, status: "todo", area, plan_date: plan, completed_at: null });

describe("weekToReview", () => {
  it("reviews this week from Friday, last week before that", () => {
    expect(weekToReview("2026-12-13")).toBe(WS); // Sunday
    expect(weekToReview("2026-12-11")).toBe(WS); // Friday
    expect(weekToReview("2026-12-14")).toBe(WS); // Monday → last week
    expect(weekToReview("2026-12-10")).toBe("2026-11-30"); // Thursday → last week
  });
});

describe("computeMetrics", () => {
  const base = {
    weekStart: WS,
    today: "2026-12-13",
    tasks: [
      done("a", "2026-12-07", "work"),
      done("b", "2026-12-08"),
      done("c", "2026-12-10", "personal", "2026-12-09"), // slid a day, still counts once
      open("d", "2026-12-13"),
      open("e", "2026-12-14"), // next week: not planned this week
      { id: "x", status: "dropped", area: "personal", plan_date: "2026-12-09", completed_at: null },
      done("old", "2026-12-06"), // last week
    ],
    dayPlans: [
      { plan_date: "2026-12-05", top3: ["z"], shutdown_done: false },
      { plan_date: "2026-12-06", top3: ["z"], shutdown_done: false },
      { plan_date: "2026-12-07", top3: ["a", "d"], shutdown_done: true },
      { plan_date: "2026-12-08", top3: ["b"], shutdown_done: false },
      { plan_date: "2026-12-09", top3: [], shutdown_done: true },
      { plan_date: "2026-12-12", top3: [], shutdown_done: false }, // not planned
      { plan_date: "2026-12-13", top3: ["d"], shutdown_done: false },
    ],
    goals: [{ id: "g", started_on: "2026-12-09", money_per_day: 20 }],
    checkins: [
      { goal_id: "g", day: "2026-12-11", kept: false },
      { goal_id: "g", day: "2026-12-13", kept: true },
    ],
  };

  it("counts tasks, planned days, Top 3 and goal days", () => {
    const m = computeMetrics(base);
    expect(m.tasks_done).toBe(3);
    expect(m.work_done).toBe(1);
    expect(m.tasks_planned).toBe(4); // a b c d
    expect(m.days_planned).toBe(4); // 7th, 8th, 9th, 13th
    expect(m.top3_set).toBe(4);
    expect(m.top3_done).toBe(2);
    expect(m.goal_days).toBe(5); // 9th–13th
    expect(m.goal_days_kept).toBe(4);
    expect(m.money_saved).toBe(80);
    expect(m.streak).toBe(1); // 12th wasn't planned
    expect(m.days_in).toBe(7);
    expect(MetricsSchema.safeParse(m).success).toBe(true);
  });

  it("only counts days that have happened, and today's goal day once checked in", () => {
    const m = computeMetrics({ ...base, today: "2026-12-10", checkins: [] });
    expect(m.days_in).toBe(4);
    expect(m.goal_days).toBe(1); // 9th; 10th not checked in yet
    expect(m.goal_days_kept).toBe(1);
  });

  it("has no money line without money goals", () => {
    const m = computeMetrics({ ...base, goals: [{ id: "g", started_on: "2026-12-09", money_per_day: null }] });
    expect(m.money_saved).toBeNull();
    expect(metricsForPrompt(m)).not.toContain("Money");
  });

  it("gives Claude numbers only", () => {
    const text = metricsForPrompt(computeMetrics(base));
    expect(text).toContain("Tasks done: 3 of 4");
    expect(text).toContain("Goal days kept: 4 of 5");
    expect(text).not.toMatch(/[a-z]{2,}\s+(betting|drinking)/i);
  });

  it("keeps Money numbers on the page and out of the prompt", () => {
    const m = computeMetrics({ ...base, money: { bills_due: 4, bills_on_time: 3, debt_paid: 612.5 } });
    expect(m.bills_due).toBe(4);
    expect(m.debt_paid).toBe(612.5);
    expect(MetricsSchema.safeParse(m).success).toBe(true);
    const sent = withoutMoney(m);
    expect(sent).not.toHaveProperty("debt_paid");
    expect(sent).not.toHaveProperty("bills_due");
    expect(metricsForPrompt(m)).not.toMatch(/612|bill|debt/i);
    expect(computeMetrics(base).bills_due).toBeNull();
  });

  it("shows hours played on the page only", () => {
    const m = computeMetrics({ ...base, playMinutes: 270 });
    expect(m.play_minutes).toBe(270);
    expect(MetricsSchema.safeParse(m).success).toBe(true);
    expect(withoutMoney(m)).not.toHaveProperty("play_minutes");
    expect(metricsForPrompt(m)).not.toMatch(/270|play|game|hour/i);
  });

  it("counts Home chores, and leaves them blank until Home is set up", () => {
    const tasks = [...base.tasks, done("h1", "2026-12-08", "home"), done("h2", "2026-12-09", "home"), open("h3", "2026-12-12", "home")];
    const m = computeMetrics({ ...base, tasks, home: true });
    expect([m.home_done, m.home_planned]).toEqual([2, 3]);
    expect(m.tasks_planned).toBe(7);
    expect(metricsForPrompt(m)).toContain("Home chores and upkeep done: 2 of 3");
    expect(computeMetrics({ ...base, home: false }).home_planned).toBeNull();
  });
});

describe("planStreak", () => {
  it("counts back from today, or yesterday when today isn't planned", () => {
    const days = ["2026-12-11", "2026-12-12"].map((d) => ({ plan_date: d, top3: ["x"], shutdown_done: false }));
    expect(planStreak(days, "2026-12-13")).toBe(2);
    expect(planStreak(days, "2026-12-14")).toBe(0);
  });
});

describe("cleanPriorities", () => {
  it("keeps up to 3 trimmed priorities", () => {
    expect(cleanPriorities([" Ship report ", "", { text: "Gym 3x", done: true }, "a", "b"])).toEqual([
      { text: "Ship report", done: false },
      { text: "Gym 3x", done: true },
      { text: "a", done: false },
    ]);
    expect(cleanPriorities(null)).toEqual([]);
  });
});

describe("rolledOutOf", () => {
  // Week of Mon Dec 7 – Sun Dec 13.
  it("counts a task that rolled forward out of the week", () => {
    expect(rolledOutOf({ plan_date: "2026-12-14", rollover_count: 4 }, "2026-12-07")).toBe(true); // was Dec 10
    expect(rolledOutOf({ plan_date: "2026-12-14", rollover_count: 1 }, "2026-12-07")).toBe(true); // was Dec 13
  });
  it("ignores tasks that started after the week or never rolled", () => {
    expect(rolledOutOf({ plan_date: "2026-12-16", rollover_count: 1 }, "2026-12-07")).toBe(false); // was Dec 15
    expect(rolledOutOf({ plan_date: "2026-12-14", rollover_count: 0 }, "2026-12-07")).toBe(false);
    expect(rolledOutOf({ plan_date: "2026-12-10", rollover_count: 3 }, "2026-12-07")).toBe(false); // still in the week
  });
  it("counts missed tasks as planned", () => {
    const m = computeMetrics({
      weekStart: "2026-12-07",
      today: "2026-12-14",
      tasks: [
        { id: "a", status: "done", area: "work", plan_date: "2026-12-08", completed_at: "2026-12-08T18:00:00Z" },
        { id: "b", status: "todo", area: "personal", plan_date: null, completed_at: null, missed: true },
      ],
      dayPlans: [],
      goals: [],
      checkins: [],
    });
    expect(m.tasks_planned).toBe(2);
    expect(m.tasks_done).toBe(1);
  });
});
