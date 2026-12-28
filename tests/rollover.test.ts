import { describe, expect, it } from "vitest";
import { bankrollNow, notCounted, rolloverCredit, oddsBand, rolloverView, unitSize, unitsOf, type LoggedPick, type Rollover } from "@/lib/rollover";

const R: Rollover = {
  id: "r",
  book: "Example Book",
  total: 1000,
  done_before: 400,
  counted_from: "2027-03-01T12:00:00Z",
  ends_on: "2027-03-10",
  min_odds: -200,
  parlays_count: false,
  bonus_amount: 20,
  status: "active",
  note: null,
};
let n = 0;
const pick = (o: Partial<LoggedPick>): LoggedPick => ({
  id: `p${++n}`,
  placed_on: "2027-03-02",
  event_at: null,
  sport: "NBA",
  event: "A vs B",
  pick: "A",
  kind: "straight",
  odds: -110,
  stake: 50,
  result: "lost",
  payout: null,
  book: "example book",
  note: null,
  funding: "cash",
  live: false,
  created_at: "2027-03-02T15:00:00Z",
  ...o,
});

describe("rollover", () => {
  it("counts settled cash bets at the book after the last update, at long enough odds", () => {
    const picks = [
      pick({ stake: 100 }),
      pick({ stake: 50, result: "won", payout: 95.45 }),
      pick({ stake: 40, odds: -250 }), // too short
      pick({ stake: 30, kind: "parlay", odds: 260 }), // parlays don't count here
      pick({ stake: 25, funding: "bonus" }), // free bet
      pick({ stake: 60, result: "pending" }),
      pick({ stake: 70, book: "Another App" }),
      pick({ stake: 80, created_at: "2027-02-28T10:00:00Z", placed_on: "2027-02-28" }), // already in done_before
      pick({ stake: 20, result: "push" }),
    ];
    const v = rolloverView(R, picks, "2027-03-06");
    expect(v.done).toBe(545.45); // the $50 winner at −110 won $45.45: that counts
    expect(v.left).toBe(454.55);
    expect(v.pct).toBe(55);
    expect(v.daysLeft).toBe(5);
    expect(v.perDay).toBe(90.91);
    expect(v.pendingStake).toBe(60);
    expect(v.cost).toBeCloseTo(20.68, 1);
    expect(v.shortWins).toBe(1);
    expect(v.shortBy).toBe(4.55);
    expect(v.notWorthIt).toBe(true);
    expect(v.skipped.map((s) => s.why).sort()).toEqual(["free bet", "odds shorter than -200", "parlay", "push"]);
  });
  it("stop now vs finish, and a safe bet size", () => {
    const r = { ...R, total: 2000, done_before: 800, min_odds: null, parlays_count: true, locked_cash: 300, bonus_amount: 200, ends_on: "2027-03-10" };
    const v = rolloverView(r, [], "2027-03-01");
    expect(v.left).toBe(1200);
    expect(v.walkAway).toBe(300);
    expect(v.balance).toBe(500);
    expect(v.finishAbout).toBeCloseTo(500 - 1200 * 0.0455, 1);
    expect(v.notWorthIt).toBe(false);
    expect(v.safeBet).toBe(25);
    expect(v.betsLeft).toBe(48);
    expect(v.betsPerDay).toBe(5);
    // A losing bet since the update comes off the balance.
    const after = rolloverView(r, [pick({ stake: 25, result: "lost", odds: -110 })], "2027-03-02");
    expect(after.balance).toBe(475);
    expect(after.left).toBe(1175);
  });
  it("finishes, and knows when it's run out", () => {
    expect(rolloverView({ ...R, done_before: 1000 }, [], "2027-03-06").finished).toBe(true);
    const late = rolloverView(R, [], "2027-03-11");
    expect(late.expired).toBe(true);
    expect(late.daysLeft).toBe(0);
  });
  it("why a bet doesn't count", () => {
    expect(notCounted(R, pick({ odds: -200 }))).toBeNull();
    expect(notCounted(R, pick({ odds: 150 }))).toBeNull();
    expect(notCounted(R, pick({ odds: null }))).toBe("no odds logged");
    expect(notCounted({ ...R, min_odds: null }, pick({ odds: null }))).toBeNull();
  });
});

describe("bankroll and units", () => {
  it("moves with your own cash results since you set it", () => {
    const picks = [
      pick({ stake: 50, result: "lost" }),
      pick({ stake: 50, result: "won", odds: 100, payout: 100 }),
      pick({ stake: 20, result: "lost", funding: "bonus" }),
      pick({ stake: 30, result: "pending" }),
      pick({ stake: 99, result: "lost", created_at: "2027-01-01T00:00:00Z" }),
    ];
    expect(bankrollNow(500, "2027-03-01T00:00:00Z", picks)).toBe(500);
    expect(bankrollNow(500, "2027-03-01T00:00:00Z", picks.slice(0, 1))).toBe(450);
  });
  it("a unit shrinks with the bankroll but doesn't grow on its own", () => {
    expect(unitSize(1000, 1000, 1)).toBe(10);
    expect(unitSize(1000, 800, 1)).toBe(8);
    expect(unitSize(1000, 1500, 1)).toBe(10);
    expect(unitSize(1000, 0, 2)).toBe(1);
    expect(unitsOf(35, 10)).toBe(3.5);
  });
  it("odds bands", () => {
    expect(oddsBand(-250)).toMatch(/Big favorites/);
    expect(oddsBand(-110)).toMatch(/^Favorites/);
    expect(oddsBand(120)).toMatch(/Even/);
    expect(oddsBand(450)).toMatch(/Long shots/);
    expect(oddsBand(null)).toMatch(/No odds/);
  });
});

describe("bonus funds and the rollover", () => {
  it("bonus funds count; a free bet doesn't", () => {
    const r = { min_odds: null, parlays_count: true };
    const p = { kind: "straight", odds: -135, result: "won" } as const;
    expect(notCounted(r, { ...p, funding: "bonus_cash" } as never)).toBeNull();
    expect(notCounted(r, { ...p, funding: "bonus" } as never)).toBe("free bet");
  });
});

describe("rollover credit", () => {
  it("a loss counts the bet; a win counts the smaller of the bet or the win", () => {
    expect(rolloverCredit(pick({ stake: 20, result: "lost", odds: -200 }))).toBe(20);
    expect(rolloverCredit(pick({ stake: 20, result: "won", odds: -200, payout: 30 }))).toBe(10);
    expect(rolloverCredit(pick({ stake: 20, result: "won", odds: 150, payout: 50 }))).toBe(20);
    expect(rolloverCredit(pick({ stake: 10, result: "won", odds: -135, funding: "bonus_cash", payout: 17.41 }))).toBe(7.41);
    expect(rolloverCredit(pick({ stake: 20, result: "push" }))).toBe(0);
    expect(rolloverCredit(pick({ stake: 20, result: "pending" }))).toBe(0);
  });
});
