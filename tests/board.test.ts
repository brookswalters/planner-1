import { describe, expect, it } from "vitest";
import { boardFill, boardOptions, espnDates, espnDays, fromCbbFeed, fromProFeed, parseEspn, searchBoard } from "@/lib/board";
import type { FeedGame } from "@/lib/cbb-link";

const now = Date.parse("2026-12-28T18:00:00Z");
const espn = {
  events: [
    {
      id: "1",
      date: "2026-12-29T01:15Z",
      competitions: [
        {
          id: "1",
          date: "2026-12-29T01:15Z",
          status: { type: { state: "pre" } },
          competitors: [
            { homeAway: "home", team: { displayName: "Northfield Comets", shortDisplayName: "Comets", abbreviation: "NFC" } },
            { homeAway: "away", team: { displayName: "Southport Gulls", shortDisplayName: "Gulls", abbreviation: "SPG" } },
          ],
          odds: [{ details: "NFC -3.5", overUnder: 47.5, homeTeamOdds: { moneyLine: -175, spreadOdds: -110 }, awayTeamOdds: { moneyLine: 150, spreadOdds: -110 } }],
        },
      ],
    },
    { id: "2", date: "2026-12-28T17:00Z", competitions: [{ id: "2", status: { type: { state: "in" } }, competitors: [{ homeAway: "home", team: { shortDisplayName: "A" } }, { homeAway: "away", team: { shortDisplayName: "B" } }] }] },
    {
      id: "3",
      date: "2026-12-30T00:00Z",
      competitions: [
        {
          id: "3",
          status: { type: { state: "pre" } },
          competitors: [
            { homeAway: "home", team: { shortDisplayName: "Owls", abbreviation: "OWL" } },
            { homeAway: "away", team: { shortDisplayName: "Hawks", abbreviation: "HWK" } },
          ],
          odds: [{ details: "HWK -2" }],
        },
      ],
    },
    { id: "4", name: "Example Open", date: "2026-12-31T12:00Z", status: { type: { state: "pre" } }, competitions: [{ id: "4", competitors: [{}, {}, {}] }] },
  ],
};

describe("board", () => {
  it("reads ESPN: upcoming matchups with the home spread from the favorite, skips games under way, keeps tournaments", () => {
    const gs = parseEspn(espn, "NFL", now);
    expect(gs.map((g) => g.title ?? `${g.away} at ${g.home}`)).toEqual(["Gulls at Comets", "Hawks at Owls", "Example Open"]);
    expect(gs[0].lines).toMatchObject({ homeSpread: -3.5, total: 47.5, mlHome: -175, mlAway: 150, homeSpreadOdds: -110 });
    expect(gs[1].lines?.homeSpread).toBe(2);
    expect(parseEspn(null, "NFL")).toEqual([]);
  });
  it("lists the bets on a game and fills the form", () => {
    const g = parseEspn(espn, "NFL", now)[0];
    const o = boardOptions(g);
    expect(o.map((x) => `${x.pick} ${x.odds}`)).toEqual(["Gulls +3.5 -110", "Comets -3.5 -110", "Gulls ML 150", "Comets ML -175", "Over 47.5 null", "Under 47.5 null"]);
    expect(boardFill(g, o[1])).toEqual({ event: "Gulls at Comets", sport: "NFL", event_at: "2026-12-29T01:15Z", pick: "Comets -3.5", kind: "straight", odds: -110 });
    expect(boardFill(g, null)).toEqual({ event: "Gulls at Comets", sport: "NFL", event_at: "2026-12-29T01:15Z" });
  });
  it("pro feed: lines and props; props are prop picks", () => {
    const gs = fromProFeed(
      [
        { away: "Away Team", home: "Home Team", start: "2026-12-29T01:00:00Z", homeSpread: 2.5, homeSpreadOdds: -105, awaySpreadOdds: -115, mlHome: 120, mlAway: -140, props: [{ player: "Sam Player", label: "passing yards", line: 250.5, over: -115, under: -105 }] },
        { away: "Old", home: "Game", start: "2026-12-28T01:00:00Z" },
      ],
      "NFL",
      now,
    );
    expect(gs).toHaveLength(1);
    const o = boardOptions(gs[0]);
    expect(o.find((x) => x.group === "Props")).toEqual({ group: "Props", pick: "Sam Player over 250.5 passing yards", odds: -115, kind: "prop", player: "Sam Player" });
    expect(o[0].pick).toBe("Away Team -2.5");
    expect(searchBoard(gs, "sam").length).toBe(1);
    expect(searchBoard(gs, "nobody").length).toBe(0);
  });
  it("college basketball from the model feed: upcoming only, your book's line", () => {
    const line = { book: "x", homeSpread: -4, homeSpreadOdds: -110, awaySpreadOdds: -110, total: 140, overOdds: -110, underOdds: -110, mlHome: -170, mlAway: 145 };
    const g = (id: string, started: boolean, books: FeedGame["books"]): FeedGame => ({ id, date: "2026-12-28", tip: "2026-12-29T00:00:00Z", started, home: "Northwood", away: "Lakeview", homeAliases: [], awayAliases: [], final: null, books, money: null });
    const gs = fromCbbFeed([g("a", false, { bookone: { open: line, last: { ...line, homeSpread: -5 }, lastAt: "" }, draftkings: { open: line, last: line, lastAt: "" } }), g("b", true, {})], "Book One");
    expect(gs.map((x) => x.id)).toEqual(["cbb-a"]);
    expect(gs[0].lines?.homeSpread).toBe(-5);
    expect(fromCbbFeed([g("a", false, { draftkings: { open: line, last: line, lastAt: "" } })], "Elsewhere")[0].lines?.homeSpread).toBe(-4);
  });
  it("ESPN dates: today through six days out", () => {
    expect(espnDates("2026-12-28")).toBe("20261228-20270103");
    expect(espnDays("2026-12-28")).toEqual(["20261228", "20261229", "20261230", "20261231", "20270101", "20270102", "20270103"]);
  });
});
