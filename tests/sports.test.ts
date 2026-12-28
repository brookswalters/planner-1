import { describe, expect, it } from "vitest";
import type { Txn } from "@/lib/money";
import {
  bankView,
  bonusWin,
  decimalOdds,
  netByMonth,
  pickNet,
  pickStats,
  record,
  seasonTotals,
  sleeperTeam,
  sportsMoney,
  stakedIn,
  wonPayout,
  toWin,
  validateFantasyShot,
  validateSlips,
  type Contest,
  type League,
  type PickRow,
  canStillWin,
  lockedIn,
  mostToSend,
  payoutLine,
  placesTotal,
  possiblePlaces,
  spare,
  type Payout,
  type Stage,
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

describe("bonus bets, live bets and banked", () => {
  const today = "2026-12-21";
  it("a bonus bet costs nothing and pays only the profit", () => {
    expect(bonusWin(10, 150)).toBe(15);
    expect(wonPayout({ stake: 10, odds: 150, funding: "bonus" })).toBe(15);
    expect(wonPayout({ stake: 10, odds: 150, funding: "cash" })).toBe(25);
    expect(pickNet(pick({ stake: 10, odds: 150, result: "won", payout: null, funding: "bonus" }))).toBe(15);
    expect(pickNet(pick({ stake: 10, odds: 150, result: "won", payout: 15, funding: "bonus" }))).toBe(15);
    expect(pickNet(pick({ stake: 10, result: "lost", funding: "bonus" }))).toBe(0);
    expect(pickNet(pick({ stake: 10, result: "push", payout: 0, funding: "bonus" }))).toBe(0);
    expect(pickNet(pick({ stake: 10, result: "cashout", payout: 4, funding: "bonus" }))).toBe(4);
    expect(pickNet(pick({ stake: 10, result: "lost" }))).toBe(-10);
  });
  it("splits cash, bonus and live, and only your cash counts toward the monthly amount", () => {
    const picks = [
      pick({ placed_on: "2026-12-02", stake: 20, odds: 100, result: "won", payout: 40 }),
      pick({ placed_on: "2026-12-03", stake: 50, result: "lost", live: true }),
      pick({ placed_on: "2026-12-04", stake: 10, odds: 200, result: "won", payout: null, funding: "bonus", live: true }),
      pick({ placed_on: "2026-12-05", stake: 25, result: "lost", funding: "bonus" }),
      pick({ placed_on: "2026-12-06", stake: 30, result: "pending", funding: "bonus" }),
    ];
    const s = pickStats(picks);
    expect(s.cash).toMatchObject({ count: 2, won: 1, lost: 1, net: -30, staked: 70 });
    expect(s.bonus).toMatchObject({ count: 2, won: 1, lost: 1, net: 20 });
    expect(s.live).toMatchObject({ count: 2, won: 1, lost: 1, net: -30 });
    expect(s.net).toBe(-10);
    expect(s.staked).toBe(70);
    expect(stakedIn(picks, "2026-12")).toBe(70);
  });
  it("banked vs still in the apps", () => {
    const picks = [pick({ stake: 100, odds: 100, result: "won", payout: 200 }), pick({ stake: 10, odds: 300, result: "won", funding: "bonus" })];
    expect(bankView(picks, 0)).toEqual({ up: 130, banked: 0, inApps: 130 });
    expect(bankView(picks, 50)).toEqual({ up: 130, banked: 50, inApps: 80 });
    expect(bankView(picks, 500)).toEqual({ up: 130, banked: 500, inApps: 0 });
    expect(bankView([pick({ stake: 40, result: "lost" })], 0)).toEqual({ up: -40, banked: 0, inApps: 0 });
  });
  it("reads bonus and live off slips, cash and not live otherwise", () => {
    const base = { event: "A vs B", pick: "A", stake: 5, kind: "straight", result: "pending" };
    const [a, b, c] = validateSlips([{ ...base, funding: "bonus", live: true }, { ...base, funding: "weird", live: "yes" }, base], today);
    expect([a.funding, a.live]).toEqual(["bonus", true]);
    expect([b.funding, b.live]).toEqual(["cash", false]);
    expect([c.funding, c.live]).toEqual(["cash", false]);
  });
});

describe("league payouts", () => {
  const row = (league_id: string, place: number | null, amount: number, extra: Partial<Payout> = {}): Payout => ({
    id: `${league_id}-${place ?? "x"}-${amount}`,
    league_id,
    place,
    label: place == null ? "Extra" : null,
    amount,
    paid_to: null,
    is_me: false,
    paid_on: null,
    ...extra,
  });
  const A = { id: "a", stage: "final" as Stage, holds_money: true };
  const B = { id: "b", stage: "semifinal" as Stage, holds_money: true };
  const pays = [row("a", 1, 400), row("a", 2, 150), row("a", 3, 50), row("b", 1, 200), row("b", 2, 75), row("b", 3, 25), row("b", null, 50)];

  it("league A: in the final", () => {
    expect(lockedIn(A, pays)).toBe(150);
    expect(canStillWin(A, pays)).toBe(400);
    expect(mostToSend([A], pays)).toBe(450);
  });
  it("league B: in the semifinal, with an extra payment", () => {
    expect(lockedIn(B, pays)).toBe(0);
    expect(canStillWin(B, pays)).toBe(200);
    expect(mostToSend([B], pays)).toBe(350);
  });
  it("both together, and what's spare", () => {
    expect(mostToSend([A, B], pays)).toBe(800);
    expect(spare(850, 800)).toBe(50);
    expect(spare(700, 800)).toBe(-100);
    expect(spare(null, 800)).toBeNull();
  });
  it("winner take all", () => {
    const W = { id: "w", stage: "semifinal" as Stage };
    expect(lockedIn(W, [row("w", 1, 300)])).toBe(0);
    expect(canStillWin(W, [row("w", 1, 300)])).toBe(300);
  });
  it("after winning league A with 1st marked as mine", () => {
    const won = pays.map((p) => (p.league_id === "a" && p.place === 1 ? { ...p, is_me: true } : p));
    expect(mostToSend([{ ...A, stage: "first" }], won)).toBe(200);
  });
  it("paid rows no longer count", () => {
    const paid = pays.map((p) => (p.league_id === "b" && p.place == null ? { ...p, paid_on: "2027-01-02" } : p));
    expect(mostToSend([B], paid)).toBe(300);
  });
  it("leagues you don't hold, unknown stages and out", () => {
    expect(mostToSend([{ ...A, holds_money: false }], pays)).toBe(0);
    expect(lockedIn({ id: "a", stage: "regular" }, pays)).toBeNull();
    expect(lockedIn({ id: "a", stage: null }, pays)).toBeNull();
    expect(canStillWin({ id: "a", stage: "out" }, pays)).toBe(0);
    expect(lockedIn({ id: "a", stage: "third_place" }, pays)).toBe(0);
    expect(canStillWin({ id: "a", stage: "third_place" }, pays)).toBe(50);
  });
  it("payout line and place totals", () => {
    const b = pays.filter((p) => p.league_id === "b");
    expect(payoutLine(b)).toBe("Pays $200 / $75 / $25 + $50 extra");
    expect(payoutLine([])).toBeNull();
    expect(placesTotal(b)).toBe(300);
    expect(possiblePlaces("final")).toEqual([1, 2]);
  });
});

describe("bonus funds that pay back like cash", () => {
  it("a win pays stake and profit, the net is the profit; a loss or push costs your cash nothing", () => {
    const b = { funding: "bonus_cash" as const, stake: 27.1, odds: -135 };
    expect(wonPayout(b)).toBe(47.17);
    expect(pickNet(pick({ ...b, result: "won", payout: null }))).toBe(20.07);
    expect(pickNet(pick({ ...b, result: "lost" }))).toBe(0);
    expect(pickNet(pick({ ...b, result: "push", payout: 27.1 }))).toBe(0);
    const s = pickStats([pick({ ...b, result: "won", payout: 47.17 }), pick({ stake: 10, odds: 100, result: "lost" })]);
    expect(s.staked).toBe(10);
  });
});
