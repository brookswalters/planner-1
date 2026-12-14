// Play: daily game share-text parsers, streaks and stats, and the video game board. Pure; shared by
// the page, the API route and tests.
import { addDays, weekDates } from "./time";

export const CATEGORIES = ["word", "sports", "trivia", "geo", "other"] as const;
export type Category = (typeof CATEGORIES)[number];

export type DailyGame = {
  id: string;
  name: string;
  url: string;
  category: Category;
  share_pattern: string | null;
  lower_better: boolean;
  mine: boolean;
  active: boolean;
  sort: number;
};
export type DailyResult = {
  id: string;
  game_id: string;
  played_on: string;
  raw_share: string | null;
  score: number | null;
  solved: boolean | null;
  details: { summary?: string; [k: string]: unknown };
};
export type Parsed = { score: number | null; solved: boolean; details: { summary: string; [k: string]: unknown } };

// ---- Built-in parsers --------------------------------------------------------------------------

const num = (s: string) => Number(s.replace(/[,.\s]/g, ""));
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
/** "1:05" → 65, "42" → 42, "1:02:03" → 3723. */
export function clockSeconds(s: string): number | null {
  const parts = s.trim().split(":").map(Number);
  if (!parts.length || parts.some((p) => !Number.isFinite(p))) return null;
  return parts.reduce((a, p) => a * 60 + p, 0);
}
export const fmtClock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;

type Builtin = { name: string; lower_better: boolean; detect: RegExp; parse: (t: string) => Parsed | null };

/** Guess-count games: "Name 123 4/6". Groups: 1 puzzle, 2 score, 3 out of. X means not solved. */
const guesses =
  (re: RegExp, max: number): Builtin["parse"] =>
  (t) => {
    const m = t.match(re);
    if (!m) return null;
    const [, puzzle, raw, outOf] = m;
    const fail = /x/i.test(raw);
    const score = fail ? null : Number(raw);
    return {
      score,
      solved: !fail,
      details: { summary: `${fail ? "X" : score}/${outOf ?? max}`, ...(puzzle ? { puzzle: num(puzzle) } : {}) },
    };
  };

export const BUILTINS: Record<string, Builtin> = {
  wordle: {
    name: "Wordle",
    lower_better: true,
    detect: /\bWordle\s+[\d,.]+\s+[1-6Xx]\/6/,
    parse: (t) => {
      const r = guesses(/\bWordle\s+([\d,.]+)\s+([1-6Xx])\/(6)/, 6)(t);
      if (r && /\bWordle\s+[\d,.]+\s+[1-6Xx]\/6\*/.test(t)) r.details.hard = true;
      return r;
    },
  },
  connections: {
    name: "Connections",
    lower_better: true,
    detect: /\bConnections\s*\n\s*Puzzle\s*#\s*\d+/i,
    parse: (t) => {
      const puzzle = t.match(/Puzzle\s*#\s*(\d+)/i);
      const rows = t
        .split("\n")
        .map((l) => [...l.trim()].filter((c) => /[🟨🟩🟦🟪]/u.test(c)))
        .filter((r) => r.length === 4);
      if (!rows.length) return null;
      const solvedRows = rows.filter((r) => r.every((c) => c === r[0])).length;
      const mistakes = rows.length - solvedRows;
      const solved = solvedRows === 4;
      return {
        score: mistakes,
        solved,
        details: {
          summary: solved ? (mistakes ? plural(mistakes, "mistake") : "Perfect") : "Not solved",
          mistakes,
          puzzle: puzzle ? Number(puzzle[1]) : null,
        },
      };
    },
  },
  strands: {
    name: "Strands",
    lower_better: true,
    detect: /\bStrands\s*#\s*\d+/i,
    parse: (t) => {
      const puzzle = t.match(/Strands\s*#\s*(\d+)/i);
      if (!puzzle) return null;
      const hints = [...t].filter((c) => c === "💡").length;
      return {
        score: hints,
        solved: true,
        details: { summary: hints ? plural(hints, "hint") : "No hints", hints, puzzle: Number(puzzle[1]) },
      };
    },
  },
  mini: {
    name: "The Mini",
    lower_better: true,
    detect: /(New York Times Mini Crossword in\s+[\d:]+|games\/mini\.html\?[^\s]*t=\d+)/i,
    parse: (t) => {
      const m = t.match(/Mini Crossword in\s+([\d:]+)/i);
      const u = t.match(/mini\.html\?[^\s]*[?&]t=(\d+)/i);
      const sec = m ? clockSeconds(m[1]) : u ? Number(u[1]) : null;
      if (sec === null) return null;
      return { score: sec, solved: true, details: { summary: fmtClock(sec), seconds: sec } };
    },
  },
  immaculate: {
    name: "Immaculate Grid",
    lower_better: false,
    detect: /Immaculate (?:Grid|Baseball Grid)\s+\d+\s+\d\/9/i,
    parse: (t) => {
      const m = t.match(/Immaculate (?:Grid|Baseball Grid)\s+(\d+)\s+(\d)\/9/i);
      if (!m) return null;
      const rarity = t.match(/Rarity:\s*([\d,]+)/i);
      const score = Number(m[2]);
      return {
        score,
        solved: score === 9,
        details: { summary: `${score}/9`, puzzle: Number(m[1]), rarity: rarity ? num(rarity[1]) : null },
      };
    },
  },
  immaculate_football: {
    name: "Immaculate Football",
    lower_better: false,
    detect: /Immaculate Football Grid\s+\d+\s+\d\/9/i,
    parse: (t) => {
      const m = t.match(/Immaculate Football Grid\s+(\d+)\s+(\d)\/9/i);
      if (!m) return null;
      const rarity = t.match(/Rarity:\s*([\d,]+)/i);
      const score = Number(m[2]);
      return {
        score,
        solved: score === 9,
        details: { summary: `${score}/9`, puzzle: Number(m[1]), rarity: rarity ? num(rarity[1]) : null },
      };
    },
  },
  poeltl: {
    name: "Poeltl",
    lower_better: true,
    detect: /\bPoeltl\s+\d+\s*[-–]\s*[\dXx]\/8/i,
    parse: guesses(/\bPoeltl\s+(\d+)\s*[-–]\s*([\dXx])\/(8)/i, 8),
  },
  worldle: {
    name: "Worldle",
    lower_better: true,
    detect: /#Worldle\s+#\d+.*?[\dXx]\/6/i,
    parse: guesses(/#Worldle\s+#(\d+)[^\n]*?([\dXx])\/(6)/i, 6),
  },
  globle: {
    name: "Globle",
    lower_better: true,
    detect: /(globle-game\.com|Avg\. Guesses)/i,
    parse: (t) => {
      const m = t.match(/=\s*(\d+)\s*$/m);
      if (!m) return null;
      const score = Number(m[1]);
      return { score, solved: true, details: { summary: plural(score, "guess").replace("guesss", "guesses") } };
    },
  },
  framed: {
    name: "Framed",
    lower_better: true,
    detect: /\bFramed\s*#\s*\d+/i,
    parse: (t) => {
      const p = t.match(/Framed\s*#\s*(\d+)/i);
      const line = t.split("\n").find((l) => l.includes("🎥"));
      if (!p || !line) return null;
      const squares = [...line].filter((c) => /[🟥🟩⬛🟨]/u.test(c));
      const at = squares.indexOf("🟩");
      const solved = at >= 0;
      return { score: solved ? at + 1 : null, solved, details: { summary: `${solved ? at + 1 : "X"}/6`, puzzle: Number(p[1]) } };
    },
  },
};

// ---- Saved (custom) parsers ------------------------------------------------------------------

/** A parser saved for a game Claude read once: a regex, which group holds the score, what means a miss. */
export type CustomParser = {
  v: 1;
  pattern: string;
  flags: string;
  score_group: number;
  max_group: number;
  fail_token: string;
  time: boolean;
};

export function parseCustom(spec: string | null): CustomParser | null {
  if (!spec || !spec.startsWith("{")) return null;
  try {
    const p = JSON.parse(spec) as CustomParser;
    if (p.v !== 1 || typeof p.pattern !== "string" || p.pattern.length > 300) return null;
    new RegExp(p.pattern, (p.flags ?? "").replace(/[^imsu]/g, ""));
    return p;
  } catch {
    return null;
  }
}

export function runCustom(p: CustomParser, text: string): Parsed | null {
  let re: RegExp;
  try {
    re = new RegExp(p.pattern, (p.flags ?? "").replace(/[^imsu]/g, ""));
  } catch {
    return null;
  }
  const m = re.exec(text.slice(0, 4000));
  if (!m) return null;
  const raw = p.score_group > 0 ? (m[p.score_group] ?? "").trim() : "";
  const max = p.max_group > 0 ? (m[p.max_group] ?? "").trim() : "";
  if (p.score_group <= 0) return { score: null, solved: true, details: { summary: "Played" } };
  if (p.fail_token && raw.toLowerCase() === p.fail_token.toLowerCase())
    return { score: null, solved: false, details: { summary: max ? `${raw}/${max}` : "Not solved" } };
  const score = p.time ? clockSeconds(raw) : Number(raw.replace(/,/g, ""));
  if (score === null || !Number.isFinite(score)) return null;
  return { score, solved: true, details: { summary: p.time ? fmtClock(score) : max ? `${raw}/${max}` : String(score) } };
}

/** Read a pasted result for a game: its built-in parser, or the one saved for it. */
export function parseFor(game: Pick<DailyGame, "share_pattern">, text: string): Parsed | null {
  const key = game.share_pattern ?? "";
  if (BUILTINS[key]) return BUILTINS[key].parse(text);
  const custom = parseCustom(key);
  return custom ? runCustom(custom, text) : null;
}

/** Which of my games a pasted result is from (built-ins first, then saved parsers). */
export function detectGame<G extends Pick<DailyGame, "id" | "share_pattern">>(
  games: G[],
  text: string,
): { game: G; parsed: Parsed } | null {
  for (const g of games) {
    const b = BUILTINS[g.share_pattern ?? ""];
    if (b && b.detect.test(text)) {
      const parsed = b.parse(text);
      if (parsed) return { game: g, parsed };
    }
  }
  for (const g of games) {
    const c = parseCustom(g.share_pattern);
    const parsed = c ? runCustom(c, text) : null;
    if (parsed) return { game: g, parsed };
  }
  return null;
}

/** A built-in parser that recognises an example share, if any (for "Add a game"). */
export const builtinFor = (text: string) => Object.entries(BUILTINS).find(([, b]) => b.detect.test(text) && b.parse(text))?.[0] ?? null;

// ---- Starter set ------------------------------------------------------------------------------

export type Starter = { key: string; name: string; url: string; category: Category; extra?: boolean };
export const STARTERS: Starter[] = [
  { key: "wordle", name: "Wordle", url: "https://www.nytimes.com/games/wordle/index.html", category: "word" },
  { key: "connections", name: "Connections", url: "https://www.nytimes.com/games/connections", category: "word" },
  { key: "strands", name: "Strands", url: "https://www.nytimes.com/games/strands", category: "word" },
  { key: "mini", name: "The Mini", url: "https://www.nytimes.com/crosswords/game/mini", category: "word" },
  { key: "immaculate", name: "Immaculate Grid", url: "https://www.immaculategrid.com", category: "sports" },
  {
    key: "immaculate_football",
    name: "Immaculate Football",
    url: "https://www.immaculategrid.com/football",
    category: "sports",
    extra: true,
  },
  { key: "poeltl", name: "Poeltl (NBA)", url: "https://poeltl.nbpa.com", category: "sports", extra: true },
  { key: "worldle", name: "Worldle", url: "https://worldle.teuteuf.fr", category: "geo", extra: true },
  { key: "globle", name: "Globle", url: "https://globle-game.com", category: "geo", extra: true },
  { key: "framed", name: "Framed (movies)", url: "https://framed.wtf", category: "trivia", extra: true },
];

// ---- Streaks + stats --------------------------------------------------------------------------

/** Days in a row with a result, ending today (or yesterday while today isn't played yet). */
export function streak(results: Pick<DailyResult, "played_on">[], today: string): number {
  const days = new Set(results.map((r) => r.played_on));
  let d = days.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (days.has(d)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

export function bestStreak(results: Pick<DailyResult, "played_on">[]): number {
  const days = [...new Set(results.map((r) => r.played_on))].sort();
  let best = 0;
  let run = 0;
  let prev = "";
  for (const d of days) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

export type GameStats = {
  played: number;
  solved: number;
  streak: number;
  best_streak: number;
  average: number | null;
  best_week: { week: string; average: number | null; solved: number } | null;
};

/** Streaks, solve count, average score (solved results with a score) and the best Monday–Sunday week. */
export function gameStats(game: Pick<DailyGame, "lower_better">, results: DailyResult[], today: string): GameStats {
  const scored = results.filter((r) => r.solved !== false && r.score !== null).map((r) => Number(r.score));
  const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 100) / 100 : null);
  const weeks = new Map<string, DailyResult[]>();
  for (const r of results) {
    const w = weekDates(r.played_on)[0];
    weeks.set(w, [...(weeks.get(w) ?? []), r]);
  }
  let best: GameStats["best_week"] = null;
  for (const [week, rs] of weeks) {
    if (rs.length < 3) continue; // a week needs a few plays to count
    const s = rs.filter((r) => r.solved !== false);
    const a = avg(s.filter((r) => r.score !== null).map((r) => Number(r.score)));
    const cand = { week, average: a, solved: s.length };
    if (!best) best = cand;
    else if (cand.solved !== best.solved && (a === null || best.average === null)) best = cand.solved > best.solved ? cand : best;
    else if (a !== null && best.average !== null && (game.lower_better ? a < best.average : a > best.average)) best = cand;
    else if (a !== null && a === best.average && cand.solved > best.solved) best = cand;
  }
  return {
    played: results.length,
    solved: results.filter((r) => r.solved !== false).length,
    streak: streak(results, today),
    best_streak: bestStreak(results),
    average: avg(scored),
    best_week: best,
  };
}

/** One message with today's results for the group chat. */
export function combinedShare(
  games: Pick<DailyGame, "id" | "name">[],
  results: DailyResult[],
  today: string,
  header = "My dailies",
): string {
  const lines: string[] = [];
  for (const g of games) {
    const r = results.find((x) => x.game_id === g.id && x.played_on === today);
    if (r) lines.push(`${g.name}: ${r.details.summary ?? (r.solved === false ? "missed" : "done")}`);
  }
  if (!lines.length) return "";
  const raws = games
    .map((g) => results.find((x) => x.game_id === g.id && x.played_on === today)?.raw_share?.trim())
    .filter((s): s is string => !!s);
  return [`${header}:`, ...lines, "", ...raws.flatMap((s) => [s, ""])].join("\n").trim();
}

// ---- Video games ------------------------------------------------------------------------------

export const PLATFORMS = ["Switch", "PS5", "Xbox", "PC", "iPhone / iPad", "Other"] as const;
export type VideoGame = {
  id: string;
  title: string;
  platform: string | null;
  status: "backlog" | "playing" | "finished" | "dropped";
  started_on: string | null;
  finished_on: string | null;
  hours: number;
  rating: number | null;
  notes: string | null;
  sort: number;
};
export type Session = {
  id: string;
  game_id: string;
  played_on: string;
  minutes: number;
  with_people: string[];
  note: string | null;
  memory_id: string | null;
};
export type Build = {
  id: string;
  name: string;
  status: "current" | "next" | "idea" | "done";
  notes: string | null;
  with_people: string[];
  done_on: string | null;
  memory_id: string | null;
  sort: number;
};

/** Hours on a game: what it had before plus logged sessions. */
export const totalHours = (g: Pick<VideoGame, "id" | "hours">, sessions: Session[]) =>
  Math.round((Number(g.hours || 0) + sessions.filter((s) => s.game_id === g.id).reduce((a, s) => a + s.minutes, 0) / 60) * 10) / 10;

/** Minutes of video games in the Monday–Sunday week starting weekStart. */
export const weekMinutes = (sessions: Pick<Session, "played_on" | "minutes">[], weekStart: string) =>
  sessions.filter((s) => s.played_on >= weekStart && s.played_on <= addDays(weekStart, 6)).reduce((a, s) => a + s.minutes, 0);

export const hoursLabel = (minutes: number) => {
  const h = Math.round((minutes / 60) * 10) / 10;
  return `${h % 1 === 0 ? h.toFixed(0) : h} h`;
};
