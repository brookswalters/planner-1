import { describe, expect, it } from "vitest";
import { bookName, closeFor, feedBook, linkPick, liveFor, moneyMoves, parseBet, type FeedGame, type FeedLine } from "@/lib/cbb-link";
import type { PickRow } from "@/lib/sports";

const line = (p: Partial<FeedLine>): FeedLine => ({ book: "x", homeSpread: -4.5, homeSpreadOdds: -110, awaySpreadOdds: -110, total: 141.5, overOdds: -105, underOdds: -115, mlHome: -190, mlAway: 160, ...p });
const game = (p: Partial<FeedGame> = {}): FeedGame => ({
  id: "g1",
  date: "2026-12-19",
  tip: "2026-12-20T00:00:00Z",
  started: true,
  home: "Northwood",
  away: "Lakeview State",
  homeAliases: ["Northwood Owls"],
  awayAliases: ["Lakeview St"],
  final: null,
  books: {
    draftkings: { open: line({ book: "draftkings", homeSpread: -3 }), last: line({ book: "draftkings", homeSpread: -5 }), lastAt: "2026-12-19T23:50:00Z" },
    bookone: { open: line({ book: "bookone", homeSpread: -3 }), last: line({ book: "bookone" }), lastAt: "2026-12-19T23:50:00Z" },
  },
  money: { volume: 30000, recentAdd: 20000, recentHours: 2, spike: true, moneySide: "home" },
  ...p,
});
const pick = (p: Partial<PickRow>): PickRow => ({ id: "p", placed_on: "2026-12-19", event: null, pick: "", odds: -110, stake: 10, result: "pending", payout: null, book: null, note: null, kind: "straight", sport: "College basketball", ...p }) as PickRow;

describe("cbb link", () => {
  it("reads spreads, totals, moneylines and pick'em from the pick text", () => {
    const g = game();
    expect(parseBet("Northwood -3.5", g)).toEqual({ market: "spread", side: "home", line: -3.5 });
    expect(parseBet("Lakeview St +6", g)).toEqual({ market: "spread", side: "away", line: 6 });
    expect(parseBet("Over 139.5", g)).toEqual({ market: "total", side: "over", line: 139.5 });
    expect(parseBet("u141", g)).toEqual({ market: "total", side: "under", line: 141 });
    expect(parseBet("Northwood ML", g)).toEqual({ market: "moneyline", side: "home", line: null });
    expect(parseBet("Lakeview State pk", g)).toEqual({ market: "spread", side: "away", line: 0 });
    expect(parseBet("Northwood vs Lakeview State -2", g)).toBeNull();
    expect(parseBet("Something else -2", g)).toBeNull();
  });
  it("links a pick to one game in the date window, else none", () => {
    const g = game();
    expect(linkPick(pick({ pick: "Northwood -3.5" }), [g])?.bet.line).toBe(-3.5);
    expect(linkPick(pick({ event: "Lakeview State at Northwood", pick: "Over 139.5" }), [g])?.bet.market).toBe("total");
    expect(linkPick(pick({ pick: "Northwood -3.5", placed_on: "2026-12-10" }), [g])).toBeNull();
    expect(linkPick(pick({ pick: "Northwood -3.5", sport: "NBA" }), [g])).toBeNull();
    expect(linkPick(pick({ pick: "Northwood -3.5", kind: "parlay" }), [g])).toBeNull();
    expect(linkPick(pick({ pick: "Northwood -3.5" }), [g, game({ id: "g2", date: "2026-12-20" })])).toBeNull();
  });
  it("closing line at your book, else DraftKings; points beaten", () => {
    const g = game();
    const l = linkPick(pick({ pick: "Northwood -3.5" }), [g])!;
    expect(feedBook("Book One", g)).toBe("bookone");
    expect(feedBook("Some other book", g)).toBe("draftkings");
    expect(closeFor(l, "Book One")).toEqual({ book: "bookone", closeOdds: -110, closeLine: -4.5, points: 1 });
    expect(closeFor(l, null)).toMatchObject({ book: "draftkings", closeLine: -5, points: 1.5 });
    const dog = linkPick(pick({ pick: "Lakeview St +6" }), [g])!;
    expect(closeFor(dog, "Book One")).toMatchObject({ closeLine: 4.5, points: 1.5 });
    const under = linkPick(pick({ pick: "Under 139.5" , event: "Lakeview State at Northwood" }), [g])!;
    expect(closeFor(under, null)).toMatchObject({ closeOdds: -115, closeLine: 141.5, points: -2 });
    const ml = linkPick(pick({ pick: "Lakeview State ML" }), [g])!;
    expect(closeFor(ml, null)).toEqual({ book: "draftkings", closeOdds: 160, closeLine: null, points: null });
    expect(closeFor(l, null)).not.toBeNull();
    expect(closeFor({ ...l, game: { ...g, started: false } }, null)).toBeNull();
  });
  it("live: line now, and big money toward a team", () => {
    const g = game({ started: false });
    const l = linkPick(pick({ pick: "Northwood -3.5" }), [g])!;
    expect(liveFor(l, "Book One")).toEqual({ book: "bookone", now: { line: -4.5, odds: -110 }, points: 1, money: { add: 20000, hours: 2, to: "Northwood" } });
    expect(moneyMoves([g, game({ id: "g3" })]).map((x) => x.id)).toEqual(["g1"]);
    expect(bookName("draftkings")).toBe("DraftKings");
    expect(bookName("bookone")).toBe("Bookone");
  });
});

describe("points against the close", () => {
  it("reads the pick's number and compares it with the saved close", async () => {
    const { pointsFromPick, pointsSummary } = await import("@/lib/cbb-link");
    expect(pointsFromPick({ pick: "Northwood -3.5", close_line: -4.5 })).toBe(1);
    expect(pointsFromPick({ pick: "Over 139.5", close_line: 141.5 })).toBe(2);
    expect(pointsFromPick({ pick: "u141", close_line: 139 })).toBe(2);
    expect(pointsFromPick({ pick: "Northwood ML", close_line: null })).toBeNull();
    expect(pointsSummary([{ pick: "Northwood -3.5", close_line: -4.5 }, { pick: "u141", close_line: 139 }, { pick: "x", close_line: null }])).toEqual({ count: 2, beat: 2, share: 100, avg: 1.5 });
  });
});
