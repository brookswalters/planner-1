import { describe, expect, it } from "vitest";
import { kindFromApple, parseAppleWorkouts, parseWhen } from "@/lib/apple-fitness";

const NOW = new Date("2026-12-15T20:00:00Z");

describe("Apple Fitness import", () => {
  it("reads Health Auto Export's REST format", () => {
    const body = {
      data: {
        workouts: [
          {
            id: "ABC-123",
            name: "Outdoor Run",
            start: "2026-12-15 06:30:00 -0600",
            end: "2026-12-15 07:02:30 -0600",
            duration: 1950,
            distance: { qty: 5.02, units: "km" },
            activeEnergyBurned: { qty: 1400, units: "kJ" },
            heartRate: { avg: { qty: 151.4, units: "bpm" } },
          },
          { name: "Traditional Strength Training", start: "2026-12-14 18:00:00 -0600", duration: 3000, activeEnergy: { qty: 310, units: "kcal" } },
        ],
      },
    };
    const [run, lift] = parseAppleWorkouts(body, NOW);
    expect(run).toMatchObject({ ext_id: "apple:ABC-123", kind: "run", title: "Outdoor Run", day: "2026-12-15", minutes: 33, distance_mi: 3.12, calories: 335, avg_hr: 151 });
    expect(run.start_at).toBe("2026-12-15T12:30:00.000Z");
    expect(lift).toMatchObject({ kind: "lift", day: "2026-12-14", minutes: 50, calories: 310, distance_mi: null });
    expect(lift.ext_id).toBe("apple:lift:2026-12-15T00:00"); // no id: kind + start (UTC)
  });

  it("reads one workout from a Shortcut, minutes as minutes", () => {
    const [w] = parseAppleWorkouts({ type: "Yoga", minutes: "45", calories: "180 kcal", start: "2026-12-15T17:00:00-06:00" }, NOW);
    expect(w).toMatchObject({ kind: "class", title: "Yoga", minutes: 45, calories: 180, day: "2026-12-15" });
    const [b] = parseAppleWorkouts({ type: "Cycling", miles: 12.3 }, NOW);
    expect(b).toMatchObject({ kind: "bike", distance_mi: 12.3, day: "2026-12-15", start_at: null });
  });

  it("evening workouts land on the Chicago day, future and junk are skipped", () => {
    const [w] = parseAppleWorkouts([{ name: "Walking", start: "2026-12-15T03:30:00Z", duration: 1200 }], NOW);
    expect(w.day).toBe("2026-12-14");
    expect(w.minutes).toBe(20);
    expect(parseAppleWorkouts([{ name: "Run", start: "2027-03-01T00:00:00Z" }, 5, null], NOW)).toHaveLength(0);
    expect(parseAppleWorkouts({ data: { workouts: [] } }, NOW)).toHaveLength(0);
  });

  it("maps Apple's activity names", () => {
    expect(kindFromApple("Functional Strength Training")).toBe("lift");
    expect(kindFromApple("HIIT")).toBe("lift");
    expect(kindFromApple("Pool Swim")).toBe("swim");
    expect(kindFromApple("Indoor Walk")).toBe("walk");
    expect(kindFromApple("Hiking")).toBe("walk");
    expect(kindFromApple("Pilates")).toBe("class");
    expect(kindFromApple("Pickleball")).toBe("sport");
    expect(kindFromApple("Elliptical")).toBe("other");
    expect(kindFromApple("HKWorkoutActivityTypeRunning")).toBe("run");
  });

  it("parses dates", () => {
    expect(parseWhen("2026-12-15 06:30 -0600")?.toISOString()).toBe("2026-12-15T12:30:00.000Z");
    expect(parseWhen("nope")).toBeNull();
  });
});
