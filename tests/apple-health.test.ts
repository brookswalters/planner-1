import { describe, expect, it } from "vitest";
import { parseAppleWorkouts } from "@/lib/apple-fitness";
import { avg, hoursMin, parseAppleDaily } from "@/lib/apple-health";

const now = new Date("2026-12-16T18:00:00Z");

describe("Apple Health sleep & steps", () => {
  it("reads Health Auto Export metrics", () => {
    const body = {
      data: {
        metrics: [
          { name: "step_count", units: "count", data: [{ date: "2026-12-15 00:00:00 -0600", qty: 8421.6 }, { date: "2026-12-16 00:00:00 -0600", qty: 2000 }, { date: "2026-12-16 09:00:00 -0600", qty: 1500 }] },
          { name: "sleep_analysis", units: "hr", data: [{ date: "2026-12-16 00:00:00 -0600", totalSleep: 7.2, inBed: 7.9, deep: 1.1, rem: 1.5, sleepEnd: "2026-12-16 06:31:00 -0600" }] },
          { name: "resting_heart_rate", units: "count/min", data: [{ date: "2026-12-16 00:00:00 -0600", qty: 57.4 }] },
        ],
        workouts: [],
      },
    };
    expect(parseAppleDaily(body, now)).toEqual([
      { day: "2026-12-15", steps: 8422 },
      { day: "2026-12-16", steps: 3500, sleep_min: 432, in_bed_min: 474, deep_min: 66, rem_min: 90, resting_hr: 57 },
    ]);
    expect(parseAppleWorkouts(body, now)).toEqual([]); // metrics alone are not a workout
  });

  it("adds up raw sleep stages by the morning they end, and ignores awake", () => {
    const body = {
      data: {
        metrics: [
          {
            name: "sleep_analysis",
            data: [
              { startDate: "2026-12-15 23:00:00 -0600", endDate: "2026-12-16 01:00:00 -0600", value: "Core" },
              { startDate: "2026-12-16 01:00:00 -0600", endDate: "2026-12-16 02:00:00 -0600", value: "Deep" },
              { startDate: "2026-12-16 02:00:00 -0600", endDate: "2026-12-16 02:20:00 -0600", value: "Awake" },
              { startDate: "2026-12-16 02:20:00 -0600", endDate: "2026-12-16 03:00:00 -0600", value: "REM" },
            ],
          },
        ],
      },
    };
    expect(parseAppleDaily(body, now)).toEqual([{ day: "2026-12-16", sleep_min: 220, deep_min: 60, rem_min: 40 }]);
  });

  it("reads a Shortcut's day, and isn't taken for a workout", () => {
    const one = { date: "2026-12-16", steps: "9001", sleep_hours: 6.5, resting_hr: 61 };
    expect(parseAppleDaily(one, now)).toEqual([{ day: "2026-12-16", steps: 9001, sleep_min: 390, resting_hr: 61 }]);
    expect(parseAppleWorkouts(one, now)).toEqual([]);
    expect(parseAppleDaily([{ date: "2026-12-15", sleep_minutes: 400 }, { date: "2030-01-01", steps: 5 }], now)).toEqual([{ day: "2026-12-15", sleep_min: 400 }]);
  });

  it("still reads a plain workout", () => {
    expect(parseAppleDaily({ type: "Run", minutes: 30 }, now)).toEqual([]);
    expect(parseAppleWorkouts({ type: "Run", minutes: 30, start: "2026-12-16T12:00:00Z" }, now)).toHaveLength(1);
  });

  it("formats", () => {
    expect(hoursMin(432)).toBe("7h 12m");
    expect(avg([1, null, 2, undefined])).toBe(2);
    expect(avg([])).toBeNull();
  });
});
