import { describe, expect, it } from "vitest";
import { breakEven, clvPoints, clvSummary, livePromos, multToOdds, oddsToMult, pickCheck, weekCheck, weekStart, whereYouWin, type Promo } from "@/lib/picks-smart";
import type { PickRow } from "@/lib/sports";

let n = 0;
const pick = (o: Partial<PickRow> & { close_odds?: number | null }): PickRow & { close_odds?: number | null } => ({
  id: `p${++n}`, placed_on: "2026-12-20", event_at: null, sport: "NBA", event: "A vs B", pick: "A", kind: "straight",
  odds: -110, stake: 10, result: "lost", payout: null, book: "Alpha", note: null, funding: "cash", live: false, ...o,
});

describe("odds", () => {
  it("break-even win rate", () => {
    expect(Math.round(breakEven(-110) * 1000) / 10).toBe(52.4);
    expect(breakEven(100)).toBe(0.5);
    expect(Math.round(breakEven(200) * 1000) / 10).toBe(33.3);
  });
  it("pick'em multipliers to odds and back", () => {
    expect(multToOdds(3)).toBe(200);
    expect(multToOdds(6)).toBe(500);
    expect(multToOdds(1.5)).toBe(-200);
    expect(multToOdds(1)).toBeNull();
    expect(oddsToMult(500)).toBe(6);
  });
});

describe("where you win and lose", () => {
  it("groups by kind, sport, price and live, with leaks needing 5+ picks", () => {
    const picks = [
      ...Array.from({ length: 6 }, () => pick({ kind: "parlay", odds: 600, result: "lost" })),
      ...Array.from({ length: 5 }, () => pick({ result: "won", payout: 19.09, sport: "NFL" })),
      pick({ result: "pending" }),
    ];
    const w = whereYouWin(picks);
    const kind = w.sections.find((s) => s.title === "Kind of bet")!;
    expect(kind.rows.map((r) => [r.label, r.won, r.lost, r.net])).toEqual([["Straight bets", 5, 0, 45.45], ["Parlays", 0, 6, -60]]);
    expect(kind.rows[1].small).toBe(true);
    expect(kind.rows[1].roi).toBe(-100);
    expect(w.leaks[0].label).toBe("Parlays");
    expect(w.sections.find((s) => s.title === "When")).toBeUndefined(); // all before the game: nothing to compare
  });
});

describe("closing line", () => {
  it("beating the close is positive", () => {
    expect(clvPoints({ odds: -110, close_odds: -130, kind: "straight" })).toBe(4.1);
    expect(clvPoints({ odds: +150, close_odds: +170, kind: "straight" })).toBe(-3);
    expect(clvPoints({ odds: -110, kind: "straight" })).toBeNull();
    expect(clvSummary([pick({ close_odds: -130 }), pick({ close_odds: -105 }), pick({})])).toMatchObject({ count: 2, beat: 1, share: 50 });
  });
});

describe("check before a pick", () => {
  const today = "2026-12-20";
  it("price, monthly amount, chasing, and how the kind has gone", () => {
    const picks = [
      ...Array.from({ length: 10 }, (_, i) => pick({ kind: "parlay", odds: 500, placed_on: `2026-12-0${(i % 9) + 1}` })),
      pick({ placed_on: today }),
      pick({ placed_on: today }),
    ];
    const c = pickCheck({ picks, today, stake: 40, odds: 500, kind: "parlay", bonus: false, limit: 150 });
    expect(c[0].text).toMatch(/16.7% of the time/);
    expect(c.find((x) => /takes the month to \$160 of your \$150/.test(x.text))).toBeTruthy();
    expect(c.find((x) => /Down \$20 today on 2 picks.*usual \$10/.test(x.text))).toBeTruthy();
    expect(c.find((x) => /Parlays have gone 0-10/.test(x.text))).toBeTruthy();
    expect(pickCheck({ picks, today, stake: 5, odds: null, kind: "straight", bonus: true, limit: 150 })).toEqual([]);
  });
});

describe("promos and the week", () => {
  const promo = (o: Partial<Promo>): Promo => ({ id: `x${++n}`, book: "Alpha", kind: "bonus_bet", title: "$25 bonus bet", amount: 25, expires_on: null, used_on: null, note: null, ...o });
  it("live promos, soonest first", () => {
    const l = livePromos([promo({ expires_on: "2026-12-30" }), promo({ expires_on: "2026-12-19" }), promo({ used_on: "2026-12-18" }), promo({ expires_on: "2026-12-21", title: "soon" }), promo({ title: "open" })], "2026-12-20");
    expect(l.map((p) => p.title)).toEqual(["soon", "$25 bonus bet", "open"]);
  });
  it("week starts Monday; check-in totals", () => {
    expect(weekStart("2026-12-20")).toBe("2026-12-14"); // a Sunday
    expect(weekStart("2026-12-14")).toBe("2026-12-14");
    const w = weekCheck({
      picks: [pick({ placed_on: "2026-12-15" }), pick({ placed_on: "2026-12-16", result: "won", payout: 30 }), pick({ placed_on: "2026-12-10" })],
      today: "2026-12-20", unit: 5,
      promos: [promo({ expires_on: "2026-12-22" })],
      books: [{ book: "Alpha", asOf: "2026-12-01", hidden: false, open: 0 }, { book: "Beta", asOf: "2026-12-19", hidden: false, open: 0 }],
    });
    expect([w.count, w.won, w.lost, w.net, w.units, w.lastNet]).toEqual([2, 1, 1, 10, 2, -10]);
    expect(w.expiring).toHaveLength(1);
    expect(w.stale).toEqual(["Alpha"]);
  });
});
