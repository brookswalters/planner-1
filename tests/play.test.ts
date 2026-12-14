import { describe, expect, it } from "vitest";
import {
  BUILTINS,
  bestStreak,
  builtinFor,
  clockSeconds,
  combinedShare,
  detectGame,
  gameStats,
  parseCustom,
  parseFor,
  runCustom,
  streak,
  totalHours,
  weekMinutes,
  type DailyResult,
} from "@/lib/play";

const SHARES = {
  wordle: "Wordle 1,640 3/6*\n\n⬛🟨⬛⬛⬛\n⬛🟩🟩⬛🟨\n🟩🟩🟩🟩🟩",
  wordleX: "Wordle 1,641 X/6\n\n⬛⬛⬛⬛⬛",
  connections: "Connections\nPuzzle #571\n🟨🟨🟨🟨\n🟩🟦🟩🟩\n🟩🟩🟩🟩\n🟦🟦🟦🟦\n🟪🟪🟪🟪",
  connectionsFail: "Connections\nPuzzle #572\n🟨🟩🟨🟨\n🟦🟨🟨🟨\n🟨🟨🟪🟨\n🟨🟨🟨🟦",
  strands: "Strands #296\n“Hit the road”\n🔵🔵💡🔵\n🔵🟡🔵💡",
  mini: "I solved the Saturday 12/12/2026 New York Times Mini Crossword in 1:05!\nhttps://www.nytimes.com/badges/games/mini.html?d=2026-12-12&t=65&c=abc",
  immaculate: "⚾ Immaculate Grid 812 7/9:\n🟩🟩🟩\n🟩⬜🟩\n🟩🟩⬜\nRarity: 412\n#ImmaculateGrid",
  football: "🏈 Immaculate Football Grid 301 9/9:\nRarity: 88",
  poeltl: "Poeltl 1123 - 4/8\n⬜🟨⬜",
  worldle: "#Worldle #1047 (14.12.2026) 3/6 (100%)\n🟩🟩🟨⬜⬜➡️",
  globle: "🌎 Dec 14, 2026 🌍\n🔥 3 | Avg. Guesses: 6.5\n🟨🟧🟥🟩 = 4\n\nhttps://globle-game.com",
  framed: "Framed #1004\n🎥 🟥 🟥 🟩 ⬛ ⬛ ⬛\n\nhttps://framed.wtf",
};

describe("built-in parsers", () => {
  it("reads each starter game's share text", () => {
    expect(BUILTINS.wordle.parse(SHARES.wordle)).toEqual({ score: 3, solved: true, details: { summary: "3/6", puzzle: 1640, hard: true } });
    expect(BUILTINS.wordle.parse(SHARES.wordleX)).toMatchObject({ score: null, solved: false, details: { summary: "X/6" } });
    expect(BUILTINS.connections.parse(SHARES.connections)).toMatchObject({
      score: 1,
      solved: true,
      details: { summary: "1 mistake", puzzle: 571 },
    });
    expect(BUILTINS.connections.parse(SHARES.connectionsFail)).toMatchObject({
      score: 4,
      solved: false,
      details: { summary: "Not solved" },
    });
    expect(BUILTINS.strands.parse(SHARES.strands)).toMatchObject({ score: 2, solved: true, details: { summary: "2 hints" } });
    expect(BUILTINS.mini.parse(SHARES.mini)).toMatchObject({ score: 65, solved: true, details: { summary: "1:05" } });
    expect(BUILTINS.mini.parse("https://www.nytimes.com/badges/games/mini.html?d=2026-12-12&t=42")).toMatchObject({ score: 42 });
    expect(BUILTINS.immaculate.parse(SHARES.immaculate)).toMatchObject({
      score: 7,
      solved: false,
      details: { summary: "7/9", rarity: 412 },
    });
    expect(BUILTINS.immaculate_football.parse(SHARES.football)).toMatchObject({ score: 9, solved: true });
    expect(BUILTINS.poeltl.parse(SHARES.poeltl)).toMatchObject({ score: 4, details: { summary: "4/8" } });
    expect(BUILTINS.worldle.parse(SHARES.worldle)).toMatchObject({ score: 3, details: { summary: "3/6", puzzle: 1047 } });
    expect(BUILTINS.globle.parse(SHARES.globle)).toMatchObject({ score: 4, details: { summary: "4 guesses" } });
    expect(BUILTINS.framed.parse(SHARES.framed)).toMatchObject({ score: 3, solved: true, details: { summary: "3/6" } });
  });

  it("works out which game a paste is from", () => {
    const games = Object.keys(BUILTINS).map((k) => ({ id: k, share_pattern: k }));
    for (const [k, text] of Object.entries(SHARES)) {
      const want = k.replace(/X$|Fail$/, "").replace(/^football$/, "immaculate_football");
      expect(detectGame(games, text)?.game.id, k).toBe(want);
    }
    expect(detectGame(games, "hello there")).toBeNull();
    expect(builtinFor(SHARES.poeltl)).toBe("poeltl");
  });
});

describe("saved parsers", () => {
  const spec = JSON.stringify({
    v: 1,
    pattern: "Costcodle #(\\d+) ([\\dX])/6",
    flags: "",
    score_group: 2,
    max_group: 0,
    fail_token: "X",
    time: false,
  });
  it("runs a saved regex parser", () => {
    expect(parseCustom(spec)).not.toBeNull();
    expect(parseFor({ share_pattern: spec }, "Costcodle #412 4/6 ⬜")).toMatchObject({ score: 4, solved: true });
    expect(parseFor({ share_pattern: spec }, "Costcodle #413 X/6")).toMatchObject({ score: null, solved: false });
    expect(parseFor({ share_pattern: spec }, "nope")).toBeNull();
    expect(detectGame([{ id: "c", share_pattern: spec }], "Costcodle #412 4/6")?.game.id).toBe("c");
  });
  it("handles times and rejects bad specs", () => {
    const t = parseCustom(
      JSON.stringify({ v: 1, pattern: "in (\\d+:\\d\\d)", flags: "i", score_group: 1, max_group: 0, fail_token: "", time: true }),
    )!;
    expect(runCustom(t, "Solved IN 2:30")).toMatchObject({ score: 150, details: { summary: "2:30" } });
    expect(parseCustom('{"v":1,"pattern":"(unclosed"}')).toBeNull();
    expect(parseCustom("wordle")).toBeNull();
    expect(clockSeconds("1:02:03")).toBe(3723);
  });
});

const res = (day: string, score: number | null, solved = true, game = "w"): DailyResult => ({
  id: day + game,
  game_id: game,
  played_on: day,
  raw_share: null,
  score,
  solved,
  details: { summary: `${score ?? "X"}/6` },
});

describe("streaks and stats", () => {
  const rs = [
    res("2026-12-01", 4),
    res("2026-12-02", 3),
    res("2026-12-03", 5),
    res("2026-12-08", 2),
    res("2026-12-09", 3),
    res("2026-12-10", 3),
    res("2026-12-12", null, false),
    res("2026-12-13", 4),
    res("2026-12-14", 3),
  ];
  it("counts streaks", () => {
    expect(streak(rs, "2026-12-14")).toBe(3);
    expect(streak(rs, "2026-12-15")).toBe(3); // not played yet today
    expect(streak(rs, "2026-12-16")).toBe(0);
    expect(bestStreak(rs)).toBe(3);
  });
  it("averages and finds the best week", () => {
    const s = gameStats({ lower_better: true }, rs, "2026-12-14");
    expect(s.played).toBe(9);
    expect(s.solved).toBe(8);
    expect(s.average).toBe(3.38);
    expect(s.best_week?.week).toBe("2026-12-07");
    expect(gameStats({ lower_better: false }, rs, "2026-12-14").best_week?.week).toBe("2026-11-30");
  });
  it("builds one share for the group chat", () => {
    const text = combinedShare(
      [
        { id: "w", name: "Wordle" },
        { id: "c", name: "Connections" },
      ],
      [{ ...res("2026-12-14", 3), raw_share: "Wordle 1 3/6" }],
      "2026-12-14",
    );
    expect(text).toBe("My dailies:\nWordle: 3/6\n\nWordle 1 3/6");
    expect(combinedShare([{ id: "w", name: "Wordle" }], [], "2026-12-14")).toBe("");
  });
});

describe("video games", () => {
  it("adds logged sessions to hours and counts the week", () => {
    const sessions = [
      { id: "1", game_id: "g", played_on: "2026-12-14", minutes: 90, with_people: [], note: null, memory_id: null },
      { id: "2", game_id: "g", played_on: "2026-12-06", minutes: 30, with_people: [], note: null, memory_id: null },
    ];
    expect(totalHours({ id: "g", hours: 10 }, sessions)).toBe(12);
    expect(weekMinutes(sessions, "2026-12-14")).toBe(90);
  });
});
