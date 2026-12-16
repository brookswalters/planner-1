import { describe, expect, it } from "vitest";
import { splitSteps, timerClock, timersIn } from "@/lib/cook";

describe("cook mode", () => {
  it("splits steps and drops numbering", () => {
    expect(splitSteps("Instructions:\n1. Heat oil.\n\nStep 2: Add onions\n- Season\n3) Serve")).toEqual(["Heat oil.", "Add onions", "Season", "Serve"]);
    expect(splitSteps(null)).toEqual([]);
  });
  it("finds timers", () => {
    expect(timersIn("Bake 25–30 minutes until golden.")).toEqual([{ label: "25–30 minutes", seconds: 1800 }]);
    expect(timersIn("Simmer for 1½ hours, then rest 10 min.").map((t) => t.seconds)).toEqual([5400, 600]);
    expect(timersIn("Cook 2 hrs")[0].seconds).toBe(7200);
    expect(timersIn("Preheat to 400 degrees. Add 2 cups.")).toEqual([]);
    expect(timersIn("Sear 90 seconds a side")[0].seconds).toBe(90);
  });
  it("formats a countdown", () => {
    expect(timerClock(90)).toBe("1:30");
    expect(timerClock(3725)).toBe("1:02:05");
  });
});
