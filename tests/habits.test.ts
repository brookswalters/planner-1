import { describe, expect, it } from "vitest";
import { bestStreak, compare, daysLabel, hitRate, routinesNow, streak, type Habit, type HabitCheck } from "@/lib/habits";

const h = (o: Partial<Habit> = {}): Habit => ({ id: "h", name: "Water", emoji: null, days: [0, 1, 2, 3, 4, 5, 6], target: 1, active: true, sort: 0, ...o });
const c = (day: string, count = 1): HabitCheck => ({ habit_id: "h", day, count });
// 2026-12-16 is a Wednesday.
const T = "2026-12-16";

describe("habits", () => {
  it("labels days", () => {
    expect(daysLabel([0, 1, 2, 3, 4, 5, 6])).toBe("Every day");
    expect(daysLabel([4, 0, 1, 2, 3])).toBe("Weekdays");
    expect(daysLabel([5, 6])).toBe("Weekends");
    expect(daysLabel([0, 2])).toBe("Mon, Wed");
  });
  it("counts a streak back from today, and an unfinished today doesn't break it", () => {
    const checks = [c("2026-12-13"), c("2026-12-14"), c("2026-12-15")];
    expect(streak(h(), checks, T)).toBe(3);
    expect(streak(h(), [...checks, c(T)], T)).toBe(4);
    expect(streak(h(), [c("2026-12-14")], T)).toBe(0); // missed yesterday
  });
  it("skips days off the schedule and needs the target count", () => {
    const wd = h({ days: [0, 1, 2, 3, 4] });
    // Fri 11th, Mon 14th, Tue 15th hit; the weekend isn't on the schedule.
    expect(streak(wd, [c("2026-12-11"), c("2026-12-14"), c("2026-12-15")], T)).toBe(3);
    const water = h({ target: 8 });
    expect(streak(water, [c("2026-12-15", 8), c("2026-12-14", 5)], T)).toBe(1);
  });
  it("finds the best run and hit rate", () => {
    const checks = [c("2026-12-01"), c("2026-12-02"), c("2026-12-03"), c("2026-12-05"), c("2026-12-06")];
    expect(bestStreak(h(), checks, "2026-12-01", "2026-12-10")).toBe(3);
    expect(hitRate(h(), checks, "2026-12-01", "2026-12-06")).toEqual({ due: 6, hit: 5 });
    expect(hitRate(h(), checks, "2026-12-01", "2026-12-07")).toEqual({ due: 6, hit: 5 }); // today not done yet
  });
  it("shows a routine from an hour before until 3 hours after, until it's done", () => {
    const r = [{ id: "r", name: "Morning", at: "07:00:00", days: [0, 1, 2, 3, 4, 5, 6], active: true, sort: 0 }];
    const steps = [
      { id: "s1", routine_id: "r", text: "Bed", minutes: null, sort: 0 },
      { id: "s2", routine_id: "r", text: "Teeth", minutes: null, sort: 1 },
    ];
    expect(routinesNow(r, steps, new Set(), T, 6 * 60)).toHaveLength(1);
    expect(routinesNow(r, steps, new Set(), T, 5 * 60 + 59)).toHaveLength(0);
    expect(routinesNow(r, steps, new Set(), T, 10 * 60 + 1)).toHaveLength(0);
    expect(routinesNow(r, steps, new Set(["s1", "s2"]), T, 7 * 60)).toHaveLength(0);
  });
  it("compares mood on days with and without something", () => {
    const ck = ["01", "02", "03", "04", "05", "06"].map((d, i) => ({ day: `2026-12-${d}`, mood: i < 3 ? 4 : 2, energy: i < 3 ? 5 : 3, note: null }));
    const r = compare(ck, (d) => d <= "2026-12-03");
    expect(r).toEqual({ days: [3, 3], mood: [4, 2], energy: [5, 3] });
    expect(compare(ck.slice(0, 4), (d) => d <= "2026-12-03")).toBe(null);
  });
});
