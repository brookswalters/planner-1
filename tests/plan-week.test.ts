import { describe, expect, it } from "vitest";
import { planWeekStart, routinesOn, showPlanNudge } from "@/lib/plan-week";

describe("plan the week", () => {
  it("plans this week early on, next week from Friday", () => {
    expect(planWeekStart("2026-12-14")).toBe("2026-12-14"); // Monday
    expect(planWeekStart("2026-12-17")).toBe("2026-12-14"); // Thursday
    expect(planWeekStart("2026-12-18")).toBe("2026-12-21"); // Friday
    expect(planWeekStart("2026-12-20")).toBe("2026-12-21"); // Sunday
  });
  it("nudges on the weekend until next week has priorities", () => {
    expect(showPlanNudge("2026-12-19", false)).toBe(true);
    expect(showPlanNudge("2026-12-20", true)).toBe(false);
    expect(showPlanNudge("2026-12-18", false)).toBe(false);
  });
  it("finds gym routines by weekday", () => {
    const r = [
      { name: "Push", weekdays: [0, 3], active: true },
      { name: "Old", weekdays: [0], active: false },
    ];
    expect(routinesOn(r, "2026-12-21").map((x) => x.name)).toEqual(["Push"]);
    expect(routinesOn(r, "2026-12-22")).toEqual([]);
  });
});
