import { describe, expect, it } from "vitest";
import { lastSeason, sleeperWrap, weekWrap, type SMatchup, type STx } from "@/lib/fantasy-wrap";
import type { League, Week } from "@/lib/sports";

const wk = (week: number, me: number, opp: number | null, opp_name: string | null = "Rival"): Week => ({ league_id: "L", week, my_score: me, opp_score: opp, opp_name });

describe("weekWrap", () => {
  const w = weekWrap([wk(1, 100, 90, "A"), wk(2, 120, 80, "B"), wk(3, 95, 96, "A"), wk(4, 130, 140, "C"), wk(5, 110, 109, "B"), wk(6, 70, 60, "C"), wk(7, 105, 100, "A")])!;
  it("finds best, worst and margins", () => {
    expect(w.best.week).toBe(4);
    expect(w.worst.week).toBe(6);
    expect(w.bigWin?.week).toBe(2);
    expect(w.closeWin?.week).toBe(5);
    expect(w.closeLoss?.week).toBe(3);
    expect(w.unlucky?.week).toBe(4);
    expect(w.avg).toBe(104.3);
  });
  it("finds streaks and head to head", () => {
    expect(w.winStreak).toEqual({ len: 3, from: 5, to: 7 });
    expect(w.loseStreak).toEqual({ len: 2, from: 3, to: 4 });
    expect(w.h2h[0]).toEqual({ name: "A", w: 2, l: 1, t: 0 });
  });
  it("is null with no scores", () => {
    expect(weekWrap([])).toBeNull();
  });
});

describe("lastSeason", () => {
  const lg = (id: string, season: number, name = "Work League"): League => ({ id, platform: "sleeper", season, name } as League);
  it("matches by name and platform a year back", () => {
    expect(lastSeason(lg("b", 2026), [lg("a", 2025, "work league "), lg("c", 2024)])?.id).toBe("a");
    expect(lastSeason(lg("b", 2026), [lg("c", 2024)])).toBeNull();
  });
});

describe("sleeperWrap", () => {
  // Roster 1 is you; roster 2 the trade partner.
  const m = (roster: number, starters: string[], pts: number[], bench: Record<string, number> = {}): SMatchup => ({
    roster_id: roster,
    starters,
    starters_points: pts,
    players: [...starters, ...Object.keys(bench)],
    players_points: { ...Object.fromEntries(starters.map((s, i) => [s, pts[i]])), ...bench },
  });
  const byWeek = new Map<number, SMatchup[]>([
    [1, [m(1, ["qb1", "rb1", "wr1"], [20, 10, 5], { wr9: 30 }), m(2, ["qb2", "rb2"], [18, 15])]],
    [2, [m(1, ["qb1", "rb2", "wa1"], [22, 12, 9]), m(2, ["qb2", "rb1"], [10, 25])]],
    [3, [m(1, ["qb1", "rb2", "wa1"], [25, 8, 11]), m(2, ["qb2", "rb1"], [12, 3])]],
  ]);
  const txs: STx[] = [
    { type: "trade", status: "complete", leg: 2, roster_ids: [1, 2], adds: { rb2: 1, rb1: 2 }, drops: { rb1: 1, rb2: 2 } },
    { type: "waiver", status: "complete", leg: 2, roster_ids: [1], adds: { wa1: 1 }, drops: { wr1: 1 } },
    { type: "free_agent", status: "failed", leg: 2, roster_ids: [1], adds: { zz: 1 }, drops: null },
  ];
  const players = { qb1: { full_name: "Quarter Back", position: "QB", team: "AAA" }, rb1: { full_name: "Run One", position: "RB" }, rb2: { full_name: "Run Two", position: "RB" }, wa1: { first_name: "Waiver", last_name: "Wire", position: "WR" } };
  const s = sleeperWrap(1, byWeek, txs, players, { 2: "Rival Team" });
  it("ranks starters by points", () => {
    expect(s.top[0]).toMatchObject({ name: "Quarter Back", pts: 67, starts: 3 });
  });
  it("credits pickups only after they were added", () => {
    expect(s.pickups).toEqual([expect.objectContaining({ name: "Waiver Wire", pts: 20, week: 2, how: "waiver" })]);
  });
  it("scores a trade from both sides after the trade", () => {
    expect(s.trades).toHaveLength(1);
    const t = s.trades[0];
    expect(t.partner).toBe("Rival Team");
    expect(t.got).toEqual([expect.objectContaining({ name: "Run Two", pts: 20 })]);
    expect(t.gave).toEqual([expect.objectContaining({ name: "Run One", pts: 28 })]);
    expect(t.net).toBe(-8);
  });
  it("adds up bench points", () => {
    expect(s.bench).toBe(30);
    expect(s.benchBest).toEqual({ week: 1, pts: 30 });
  });
});
