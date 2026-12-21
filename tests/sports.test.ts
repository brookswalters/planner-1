import { describe, expect, it } from "vitest";
import type { Txn } from "@/lib/money";
import {
  decimalOdds,
  netByMonth,
  pickNet,
  pickStats,
  record,
  seasonTotals,
  sleeperTeam,
  sportsMoney,
  stakedIn,
  toWin,
  validateFantasyShot,
  validateSlips,
  type Contest,
  type League,
  type PickRow,
} from "@/lib/sports";

let n = 0;
const pick = (p: Partial<PickRow>): PickRow => ({
  id: String(++n),
  placed_on: "2026-12-01",
  event_at: null,
  sport: "NFL",
  event: "A vs B",
  pick: "A",
  kind: "straight",
  odds: -110,
  stake: 10,
  result: "pending",
  payout: null,
  book: null,
  note: null,
  ...p,
});

describe("odds", () => {
  it("converts American odds", () => {
    expect(decimalOdds(150)).toBe(2.5);
    expect(decimalOdds(-200)).toBe(1.5);
    expect(toWin(10, -110)).toBe(19.09);
    expect(toWin(10, null)).toBeNull();
  });
  it("nets each result", () => {
    expect(pickNet(pick({ result: "won" }))).toBe(9.09);
    expect(pickNet(pick({ result: "won", payout: 25 }))).toBe(15);
    expect(pickNet(pick({ result: "lost" }))).toBe(-10);
    expect(pickNet(pick({ result: "push", payout: 10 }))).toBe(0);
    expect(pickNet(pick({ result: "cashout", payout: 6 }))).toBe(-4);
    expect(pickNet(pick({}))).toBe(0);
  });
});

describe("totals", () => {
  const picks = [
    pick({ placed_on: "2026-12-02", result: "won", odds: 100, stake: 20 }),
    pick({ placed_on: "2026-12-03", result: "lost", stake: 10, sport: "NBA" }),
    pick({ placed_on: "2026-12-04", result: "pending", stake: 5 }),
    pick({ placed_on: "2026-11-20", result: "lost", stake: 30 }),
  ];
  it("adds up a range", () => {
    const s = pickStats(picks, "2026-12-01", "2026-12-31");
    expect(s).toMatchObject({ count: 3, won: 1, lost: 1, staked: 30, net: 10, pending: 1, pendingStake: 5, winRate: 50 });
    expect(s.roi).toBe(33.3);
    expect(s.bySport.map((b) => b.sport)).toEqual(["NFL", "NBA"]);
    expect(stakedIn(picks, "2026-12")).toBe(35);
  });
  it("nets by month, oldest first", () => {
    expect(netByMonth(picks, "2026-12-21", 3)).toEqual([
      { month: "2026-10", net: 0 },
      { month: "2026-11", net: -30 },
      { month: "2026-12", net: 10 },
    ]);
  });
  it("adds a season across fantasy, contests and picks", () => {
    const l = { season: 2026, entry_fee: 50, winnings: 200 } as League;
    const old = { season: 2025, entry_fee: 50, winnings: 0 } as League;
    const c = { deadline: "2026-03-15T12:00:00Z", status: "done", entry_fee: 20, winnings: 0 } as Contest;
    const t = seasonTotals(2026, [l, old], [c], picks);
    expect(t.fantasy).toEqual({ fees: 50, won: 200 });
    expect(t.pools).toEqual({ fees: 20, won: 0 });
    expect(t.total).toBe(200 - 50 - 20 + (10 - 30));
    expect(record({ wins: 9, losses: 4, ties: 1 })).toBe("9-4-1");
    expect(record({ wins: 9, losses: 4, ties: 0 })).toBe("9-4");
  });
});

describe("sleeper", () => {
  const rosters = [
    { roster_id: 1, owner_id: "me", settings: { wins: 8, losses: 5, ties: 0, fpts: 1500, fpts_decimal: 25, fpts_against: 1400, fpts_against_decimal: 50 } },
    { roster_id: 2, owner_id: "u2", settings: { wins: 10, losses: 3, ties: 0, fpts: 1600 } },
    { roster_id: 3, owner_id: "u3", settings: { wins: 8, losses: 5, ties: 0, fpts: 1450 } },
  ];
  const users = [
    { user_id: "me", display_name: "me1", metadata: { team_name: "My Team" } },
    { user_id: "u2", display_name: "rival" },
  ];
  it("finds your team, record, rank and a week's matchup", () => {
    const t = sleeperTeam("me", rosters, users, [
      { roster_id: 1, matchup_id: 1, points: 120.5 },
      { roster_id: 2, matchup_id: 1, points: 99.1 },
      { roster_id: 3, matchup_id: 2, points: 80 },
    ])!;
    expect(t).toMatchObject({ team_name: "My Team", wins: 8, losses: 5, rank: 2, teams: 3, points_for: 1500.25, points_against: 1400.5 });
    expect(t.week).toEqual({ my_score: 120.5, opp_name: "rival", opp_score: 99.1 });
    expect(sleeperTeam("nobody", rosters, users, null)).toBeNull();
  });
  it("finds you as a co-owner", () => {
    expect(sleeperTeam("co", [{ ...rosters[2], co_owners: ["co"] }], [], null)?.wins).toBe(8);
  });
});

describe("money", () => {
  const t = (description: string, amount: number, category = "Shopping"): Txn => ({ posted_on: "2026-12-05", description, amount, category }) as Txn;
  it("finds sportsbook and fantasy site charges", () => {
    const m = sportsMoney([t("DRAFTKINGS 1234", -50), t("FANDUEL", 120), t("Corner Grocery", -40), t("Something", -15, "Gambling"), t("DK", -5, "Transfer")], "2026-12-01", "2026-12-31");
    expect(m).toEqual({ out: 65, back: 120, net: 55, count: 3 });
  });
});

describe("screenshots", () => {
  it("keeps a sane fantasy read", () => {
    expect(validateFantasyShot({ league: " Work League ", wins: 7, losses: 99, rank: 0, my_score: 101.234 })).toMatchObject({ league: "Work League", wins: 7, losses: null, rank: null, my_score: 101.23 });
    expect(validateFantasyShot({})).toBeNull();
  });
  it("keeps valid slips", () => {
    const s = validateSlips(
      [
        { event: "A vs B", pick: "A -3", stake: 10, odds: -110, result: "won", kind: "straight", placed_on: "2026-12-01" },
        { event: "C vs D", pick: "Over", stake: 5, odds: 50, result: "nope", kind: "weird", placed_on: "2027-01-01" },
        { event: "", pick: "x", stake: 5 },
        { event: "E", pick: "F", stake: 0 },
      ],
      "2026-12-21",
    );
    expect(s.length).toBe(2);
    expect(s[1]).toMatchObject({ odds: null, result: "pending", kind: "straight", placed_on: null });
  });
});
