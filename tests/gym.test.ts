import { describe, expect, it } from "vitest";
import { daysLabel, goalStreak, isGymBill, isRecovery, recoveryIn, lastTime, newBests, oneRepMax, personalBests, progressLine, setsSummary, weekCounts, weekdayOf, type GymSet, type Workout } from "@/lib/gym";

const W = (id: string, day: string, o: Partial<Workout> = {}): Workout => ({ id, day, routine_id: null, kind: "lift", title: "Push", minutes: null, distance_mi: null, feel: null, notes: null, ...o });
let n = 0;
const S = (workout_id: string, exercise_id: string, weight_lbs: number | null, reps: number | null, sort = n): GymSet => ({ id: `s${n++}`, workout_id, exercise_id, sort, reps, weight_lbs });

describe("gym", () => {
  it("weekdays and labels", () => {
    expect(weekdayOf("2026-12-14")).toBe(0); // Monday
    expect(weekdayOf("2026-12-20")).toBe(6);
    expect(daysLabel([0, 2, 4])).toBe("Mon, Wed, Fri");
    expect(daysLabel([4, 3, 2, 1, 0])).toBe("Weekdays");
    expect(daysLabel([])).toBe("No set days");
  });
  it("estimates a one-rep max", () => {
    expect(oneRepMax(135, 1)).toBe(135);
    expect(oneRepMax(135, 10)).toBe(180);
    expect(oneRepMax(null, 10)).toBeNull();
    expect(oneRepMax(0, 10)).toBeNull();
  });
  it("finds bests and marks new ones", () => {
    const ws = new Map([W("a", "2026-12-01"), W("b", "2026-12-08")].map((w) => [w.id, w]));
    const sets = [S("a", "bench", 135, 8), S("a", "bench", 135, 6), S("b", "bench", 135, 9), S("b", "bench", 145, 5), S("b", "bench", 140, 8)];
    const pb = personalBests(sets, ws).get("bench")!;
    expect(pb.heaviest).toMatchObject({ weight: 145, reps: 5 });
    expect(pb.strongest).toMatchObject({ weight: 140, reps: 8, e1rm: 177 });
    // 135×9 beats 135×8, then 145×5 beats that; 140×8 is lighter than 145.
    expect([...newBests("b", sets, ws)].map((id) => sets.find((s) => s.id === id)!.weight_lbs)).toEqual([135, 145]);
    expect(newBests("a", sets, ws).size).toBe(0); // first time isn't a best
  });
  it("remembers last time and summarizes sets", () => {
    const ws = new Map([W("a", "2026-12-01"), W("b", "2026-12-08"), W("c", "2026-12-10")].map((w) => [w.id, w]));
    const sets = [S("a", "squat", 185, 5, 0), S("b", "squat", 195, 5, 0), S("b", "squat", 195, 5, 1), S("b", "squat", 195, 5, 2), S("c", "bench", 135, 8, 0)];
    const lt = lastTime("squat", sets, ws)!;
    expect(lt.day).toBe("2026-12-08");
    expect(setsSummary(lt.sets)).toBe("3 × 5 @ 195");
    expect(lastTime("squat", sets, ws, "b")!.day).toBe("2026-12-01");
    expect(setsSummary([S("x", "e", 135, 8), S("x", "e", 135, 6)])).toBe("8, 6 @ 135");
    expect(setsSummary([S("x", "e", 135, 5), S("x", "e", 155, 3)])).toBe("135 × 5, 155 × 3");
    expect(setsSummary([S("x", "e", null, 12), S("x", "e", null, 12)])).toBe("2 × 12");
    expect(progressLine("squat", sets, ws).map((p) => p.day)).toEqual(["2026-12-01", "2026-12-08"]);
  });
  it("counts days per week and the goal streak", () => {
    const ws = [W("1", "2026-12-14"), W("2", "2026-12-14", { kind: "run" }), W("3", "2026-12-16"), W("4", "2026-12-08"), W("5", "2026-12-10"), W("6", "2026-12-12"), W("7", "2026-12-01")];
    const { thisWeek, history } = weekCounts(ws, "2026-12-16", 3);
    expect(thisWeek).toBe(2); // two sessions Monday count once
    expect(history.map((h) => h.count)).toEqual([1, 3, 2]);
    expect(goalStreak(history, 3)).toBe(1); // last week hit it; this week not yet
    expect(goalStreak([{ count: 3 }, { count: 3 }, { count: 3 }], 3)).toBe(3);
    expect(goalStreak([{ count: 3 }, { count: 1 }, { count: 0 }], 3)).toBe(0);
  });
  it("spots the gym bill in Money", () => {
    expect(isGymBill({ name: "Planet Fitness", category: null })).toBe(true);
    expect(isGymBill({ name: "Membership", category: "Gym" })).toBe(true);
    expect(isGymBill({ name: "Rent", category: "Housing" })).toBe(false);
  });

  it("sauna and the like count on their own, not toward the goal", () => {
    const ws = [
      W("a", "2026-12-14", { kind: "sauna", minutes: 15 }),
      W("b", "2026-12-15", { kind: "lift" }),
      W("c", "2026-12-15", { kind: "steam", minutes: 10 }),
      W("d", "2026-12-16", { kind: "sauna", minutes: 20 }),
      W("e", "2026-12-07", { kind: "cold", minutes: 3 }),
    ];
    expect(weekCounts(ws, "2026-12-16", 1).thisWeek).toBe(1);
    const r = recoveryIn(ws, "2026-12-14", "2026-12-20");
    expect(r.sessions).toBe(3);
    expect(r.minutes).toBe(45);
    expect(r.byKind.get("sauna")).toEqual({ sessions: 2, minutes: 35 });
    expect(isRecovery("hottub")).toBe(true);
    expect(isRecovery("run")).toBe(false);
  });
});
