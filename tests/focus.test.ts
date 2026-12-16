import { describe, expect, it } from "vitest";
import { clockOf, elapsedMs, hm, hoursByArea, minutesToLog, remainingMs, type Running } from "@/lib/focus";

const r: Running = { taskId: null, title: "Deck", area: "work", startedAt: 0, minutes: 25 };
describe("focus", () => {
  it("counts down, minus pauses", () => {
    expect(clockOf(remainingMs(r, 60_000))).toBe("24:00");
    const paused = { ...r, pausedAt: 10 * 60_000, pausedMs: 0 };
    expect(elapsedMs(paused, 20 * 60_000)).toBe(10 * 60_000);
    const resumed = { ...r, pausedMs: 5 * 60_000 };
    expect(clockOf(remainingMs(resumed, 20 * 60_000))).toBe("10:00");
    expect(remainingMs(r, 99 * 60_000)).toBe(0);
  });
  it("logs whole minutes, at least one, at most the length", () => {
    expect(minutesToLog(r, 10_000)).toBe(1);
    expect(minutesToLog(r, 12.4 * 60_000)).toBe(12);
    expect(minutesToLog(r, 90 * 60_000)).toBe(25);
  });
  it("adds up hours by area", () => {
    const s = (area: string, minutes: number) => ({ area, minutes, started_at: "", task_id: null });
    expect(hoursByArea([s("work", 50), s("personal", 25), s("work", 25), s("bogus", 9)])).toEqual([
      { area: "work", minutes: 75 },
      { area: "personal", minutes: 25 },
    ]);
    expect(hm(75)).toBe("1h 15m");
    expect(hm(120)).toBe("2h");
    expect(hm(25)).toBe("25m");
  });
});
