import { describe, expect, it } from "vitest";
import { pickYear, pickYears } from "@/lib/picks-year";
import type { PickRow } from "@/lib/sports";

let n = 0;
const p = (placed_on: string, result: PickRow["result"], stake: number, odds: number | null, extra: Partial<PickRow> = {}): PickRow => ({
  id: String(++n), placed_on, event_at: null, sport: "NFL", event: "Game", pick: "Team", kind: "straight", odds, stake, result, payout: null, book: "App A", note: null, ...extra,
});

describe("pickYear", () => {
  const picks = [
    p("2026-01-05", "won", 10, 100),
    p("2026-01-12", "won", 10, 100),
    p("2026-01-20", "won", 10, 100, { sport: "NBA", kind: "parlay", book: "App B" }),
    p("2026-02-02", "lost", 50, -110),
    p("2026-02-09", "lost", 20, -110),
    p("2026-03-01", "won", 5, 600, { kind: "parlay" }),
    p("2026-03-02", "pending", 10, 100),
    p("2026-04-01", "won", 10, 100, { funding: "bonus" }),
    p("2025-06-01", "lost", 30, 100),
  ];
  const y = pickYear(picks, 2026)!;
  it("adds up the year", () => {
    expect(y.stats.won).toBe(5);
    expect(y.stats.lost).toBe(2);
    expect(y.stats.net).toBe(10 + 10 + 10 - 50 - 20 + 30 + 10);
    expect(y.prevNet).toBe(-30);
  });
  it("finds best and worst months, hits and misses, streaks", () => {
    expect(y.bestMonth?.label).toBe("Jan");
    expect(y.worstMonth).toMatchObject({ label: "Feb", net: -70 });
    expect(y.bestHit?.placed_on).toBe("2026-03-01");
    expect(y.worstMiss?.stake).toBe(50);
    expect(y.winStreak).toBe(3);
    expect(y.loseStreak).toBe(2);
  });
  it("groups by sport, kind and app; average uses your own cash only", () => {
    expect(y.bySport.find((x) => x.name === "NBA")).toMatchObject({ count: 1, net: 10 });
    expect(y.byKind.find((x) => x.name === "Parlays")).toMatchObject({ count: 2, net: 40 });
    expect(y.byApp.map((x) => x.name)).toEqual(["App A", "App B"]);
    expect(y.avgStake).toBe(17.5);
  });
  it("is null for a year with nothing settled; lists years", () => {
    expect(pickYear(picks, 2024)).toBeNull();
    expect(pickYears(picks)).toEqual([2026, 2025]);
  });
});
