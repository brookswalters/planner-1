import { describe, expect, it } from "vitest";
import { cleanPriorities, computeMetrics, firstPlanDate, metricsForPrompt, MetricsSchema, planStreak, weekToReview } from "@/lib/review";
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
const open = (id: string, plan: string) => ({ id, status: "todo", area: "personal", plan_date: plan, completed_at: null });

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
});

describe("computeMetrics after rollover", () => {
  // Reviewed Monday 12/14, after the rollover moved last week's undone tasks into this week.
  const week = (tasks: Parameters<typeof computeMetrics>[0]["tasks"]) =>
    computeMetrics({ weekStart: WS, today: "2026-12-14", tasks, dayPlans: [], goals: [], checkins: [] });
  const doneThree = [done("a", "2026-12-07"), done("b", "2026-12-08"), done("c", "2026-12-11")];
  const garage = { id: "garage", status: "todo", area: "personal", plan_date: "2026-12-14", completed_at: null, rollover_count: 1 };

  it("counts a task that rolled out of the week as planned but not done there", () => {
    const m = week([...doneThree, { ...garage, original_plan_date: "2026-12-10" }]);
    expect(m.tasks_planned).toBe(4);
    expect(m.tasks_done).toBe(3);
    expect(metricsForPrompt(m)).toContain("Tasks done: 3 of 4 planned");
  });

  it("estimates the first day from rollover_count when original_plan_date isn't there yet", () => {
    expect(firstPlanDate(garage)).toBe("2026-12-13");
    expect(week([...doneThree, garage]).tasks_planned).toBe(4);
    expect(week([...doneThree, { ...garage, original_plan_date: undefined, rollover_count: 0 }]).tasks_planned).toBe(3);
  });

  it("still counts it once it's done next week, and not if it was dropped", () => {
    const later = { ...done("garage", "2026-12-15", "personal", "2026-12-15"), original_plan_date: "2026-12-10" };
    const m = computeMetrics({ weekStart: WS, today: "2026-12-15", tasks: [...doneThree, later], dayPlans: [], goals: [], checkins: [] });
    expect(m.tasks_planned).toBe(4);
    expect(m.tasks_done).toBe(3);
    expect(week([...doneThree, { ...garage, original_plan_date: "2026-12-10", status: "dropped" }]).tasks_planned).toBe(3);
  });

  it("counts it in the week it's in now as well", () => {
    const next = computeMetrics({ weekStart: "2026-12-14", today: "2026-12-14", tasks: [{ ...garage, original_plan_date: "2026-12-10" }], dayPlans: [], goals: [], checkins: [] });
    expect(next.tasks_planned).toBe(1);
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
