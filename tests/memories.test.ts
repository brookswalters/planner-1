import { describe, expect, it } from "vitest";
import { gameResult, onThisDay, passport, splitPeople, validateMemoryDrafts, yearInReview, type Memory } from "@/lib/memories";

let n = 0;
const mem = (p: Partial<Memory>): Memory => ({
  id: String(++n),
  user_id: "u",
  happened_on: "2026-06-01",
  kind: "game",
  title: "Game",
  place: null,
  people: [],
  notes: null,
  rating: null,
  details: {},
  photo_paths: [],
  created_at: "",
  ...p,
});

describe("gameResult", () => {
  it("uses the score when my team is known", () => {
    expect(gameResult({ home_team: "Milwaukee Bucks", away_team: "Chicago Bulls", home_score: 110, away_score: 99, my_team: "Bucks" })).toBe("W");
    expect(gameResult({ home_team: "Brewers", away_team: "Cubs", home_score: 2, away_score: 5, my_team: "brewers" })).toBe("L");
  });
  it("falls back to the stated result", () => {
    expect(gameResult({ my_team: "Bucks", result: "win" })).toBe("W");
    expect(gameResult({})).toBeNull();
  });
});

describe("passport", () => {
  it("groups venues and keeps my record there", () => {
    const list = [
      mem({ place: "Fiserv Forum", details: { sport: "NBA", my_team: "Bucks", result: "win" }, happened_on: "2025-01-10" }),
      mem({ place: "fiserv forum ", details: { sport: "NBA", my_team: "Bucks", result: "loss" }, happened_on: "2026-02-01" }),
      mem({ place: "American Family Field", details: { sport: "MLB" } }),
      mem({ place: "Somewhere", kind: "concert" }),
    ];
    const { stops, total } = passport(list);
    expect(stops).toHaveLength(2);
    expect(stops[0]).toMatchObject({ venue: "fiserv forum", visits: 2, w: 1, l: 1, first: "2025-01-10", last: "2026-02-01" });
    expect(total).toEqual({ w: 1, l: 1, t: 0, games: 3 });
  });
});

describe("onThisDay and year in review", () => {
  const list = [
    mem({ happened_on: "2024-12-14", title: "A", people: ["Austin"], place: "Fiserv Forum" }),
    mem({ happened_on: "2026-12-14", title: "today" }),
    mem({ happened_on: "2025-12-14", title: "B", kind: "golf_round", details: { score: 88 }, people: ["Austin", "Dad"] }),
    mem({ happened_on: "2025-07-04", kind: "trip", place: "Door County", people: ["Ken"] }),
    mem({ happened_on: "2025-08-01", kind: "golf_round", details: { score: 84 }, people: ["austin"] }),
  ];
  it("finds this date in earlier years", () => {
    expect(onThisDay(list, "2026-12-14").map((m) => m.title)).toEqual(["B", "A"]);
  });
  it("counts a year", () => {
    const y = yearInReview(list, 2025);
    expect(y.total).toBe(3);
    expect(y.rounds).toBe(2);
    expect(y.bestGolf).toBe(84);
    expect(y.people[0]).toEqual({ name: "Austin", n: 2 });
    expect(y.byKind.map((k) => k.kind)).toEqual(["golf_round", "trip"]);
  });
});

describe("brain dump memories", () => {
  it("keeps game details only for games and drops future dates", () => {
    const out = validateMemoryDrafts(
      [
        { kind: "game", title: "Bucks vs Bulls", happened_on: "2026-12-13", place: "Fiserv Forum", people: ["Austin"], notes: null, sport: "NBA", home_team: "Bucks", away_team: "Bulls", home_score: null, away_score: null, my_team: "Bucks", result: "win", golf_score: null },
        { kind: "concert", title: "Show", happened_on: "2026-12-12", place: null, people: [], notes: "", sport: "NBA", home_team: "x", away_team: null, home_score: null, away_score: null, my_team: null, result: null, golf_score: null },
        { kind: "trip", title: "Future", happened_on: "2026-12-20", place: null, people: [], notes: null },
        { kind: "nope", title: "", happened_on: "bad" },
      ],
      "2026-12-14",
    );
    expect(out).toHaveLength(2);
    expect(out[0].details).toEqual({ sport: "NBA", home_team: "Bucks", away_team: "Bulls", my_team: "Bucks", result: "win" });
    expect(out[1].details).toEqual({});
    expect(out[1].notes).toBeNull();
  });
  it("splits people", () => {
    expect(splitPeople("Austin, Ken and Dad & Austin")).toEqual(["Austin", "Ken", "Dad"]);
  });
});
