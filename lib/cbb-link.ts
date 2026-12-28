// College basketball picks ↔ games from your own model's feed: closing lines, line now, and big money.
// Picks page only; owner-only. Pure (the feed is fetched by /api/sports/cbb).
import type { PickRow } from "./sports";

export type FeedLine = {
  book: string;
  homeSpread: number | null;
  homeSpreadOdds: number | null;
  awaySpreadOdds: number | null;
  total: number | null;
  overOdds: number | null;
  underOdds: number | null;
  mlHome: number | null;
  mlAway: number | null;
};
export type FeedMoney = { volume: number; recentAdd: number | null; recentHours: number | null; spike: boolean; moneySide: "home" | "away" | null };
export type FeedGame = {
  id: string;
  date: string;
  tip: string | null;
  started: boolean;
  home: string;
  away: string;
  homeAliases: string[];
  awayAliases: string[];
  final: { home: number; away: number } | null;
  books: Record<string, { open: FeedLine; last: FeedLine; lastAt: string }>;
  money: FeedMoney | null;
};

export type Bet = { market: "spread" | "total" | "moneyline"; side: "home" | "away" | "over" | "under"; line: number | null };
export type Linked = { game: FeedGame; bet: Bet };

const norm = (s: string) => ` ${s.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9.+-]+/g, " ").replace(/\s+/g, " ").trim()} `;
const words = (s: string) => ` ${s.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim()} `;
const has = (text: string, name: string) => name.trim().length >= 3 && words(text).includes(words(name));
const names = (g: FeedGame, side: "home" | "away") => [side === "home" ? g.home : g.away, ...(side === "home" ? g.homeAliases : g.awayAliases)];
const hits = (text: string, g: FeedGame, side: "home" | "away") => names(g, side).some((n) => has(text, n));

const addDays = (d: string, n: number) => {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};

/** Over/under, a spread (+3.5, -2, pk) or a moneyline, from the pick text; the side from the team named. */
export function parseBet(text: string, g: FeedGame): Bet | null {
  const t = norm(text);
  const ou = t.match(/ (over|under|o|u) ?(\d{2,3}(?:\.5)?) /);
  if (ou) return { market: "total", side: ou[1].startsWith("o") ? "over" : "under", line: Number(ou[2]) };
  const home = hits(text, g, "home");
  const away = hits(text, g, "away");
  if (home === away) return null; // neither team, or both: can't tell the side
  const side = home ? "home" : "away";
  if (/ (ml|moneyline|money line|to win) /.test(t)) return { market: "moneyline", side, line: null };
  if (/ (pk|pick em|pickem) /.test(t)) return { market: "spread", side, line: 0 };
  const sp = t.match(/ ([+-]\d{1,2}(?:\.5)?) /);
  if (sp) return { market: "spread", side, line: Number(sp[1]) };
  return null;
}

/**
 * The game a pick is on: a college basketball (or untagged) straight bet whose text names a team in a game
 * dated the day before to two days after it was placed. One game only; anything unclear stays unlinked.
 */
export function linkPick(p: Pick<PickRow, "pick" | "event" | "placed_on" | "sport" | "kind">, games: FeedGame[]): Linked | null {
  if (p.sport && p.sport !== "College basketball") return null;
  if (p.kind !== "straight") return null;
  const lo = addDays(p.placed_on, -1);
  const hi = addDays(p.placed_on, 2);
  const text = `${p.event ?? ""} ${p.pick}`;
  const found = games.filter((g) => g.date >= lo && g.date <= hi && (hits(text, g, "home") || hits(text, g, "away")));
  // Both teams named (an event like "Duke vs Kentucky") beats a single name.
  const both = found.filter((g) => hits(text, g, "home") && hits(text, g, "away"));
  const pickFrom = both.length === 1 ? both : found;
  if (pickFrom.length !== 1) return null;
  const game = pickFrom[0];
  const bet = parseBet(p.pick, game) ?? (parseBet(text, game)?.market === "total" ? parseBet(text, game) : null);
  return bet ? { game, bet } : null;
}

/** The feed's book for the sportsbook you typed (else the market's close at DraftKings, else any). */
export function feedBook(book: string | null | undefined, g: FeedGame) {
  const b = (book ?? "").toLowerCase().replace(/[^a-z]/g, "");
  const keys = Object.keys(g.books);
  // The feed's own book names; Sleeper's prices are Kalshi's exchange.
  const want = keys.find((k) => b && (b.includes(k) || k.includes(b))) ?? (b.includes("sleeper") && g.books.kalshi ? "kalshi" : null);
  return want ?? (g.books.draftkings ? "draftkings" : (keys[0] ?? null));
}

/** A line for your side: the number (side-adjusted) and price. */
export function sideLine(l: FeedLine, bet: Bet): { line: number | null; odds: number | null } | null {
  if (bet.market === "spread") {
    if (l.homeSpread == null) return null;
    return bet.side === "home" ? { line: l.homeSpread, odds: l.homeSpreadOdds } : { line: -l.homeSpread, odds: l.awaySpreadOdds };
  }
  if (bet.market === "total") return l.total == null ? null : { line: l.total, odds: bet.side === "over" ? l.overOdds : l.underOdds };
  const odds = bet.side === "home" ? l.mlHome : l.mlAway;
  return odds == null ? null : { line: null, odds };
}

/** Points better than the close (+ = you beat it). Spreads and totals only. */
export function linePoints(bet: Bet, closeLine: number | null) {
  if (bet.line == null || closeLine == null) return null;
  if (bet.market === "spread") return Math.round((bet.line - closeLine) * 10) / 10;
  if (bet.market === "total") return Math.round((bet.side === "over" ? closeLine - bet.line : bet.line - closeLine) * 10) / 10;
  return null;
}

/** The closing line for a pick once its game has started (the last line before tip at your book). */
export function closeFor(l: Linked, book: string | null | undefined) {
  if (!l.game.started) return null;
  const k = feedBook(book, l.game);
  const s = k ? sideLine(l.game.books[k].last, l.bet) : null;
  if (!k || !s || s.odds == null) return null;
  return { book: k, closeOdds: s.odds, closeLine: s.line, points: linePoints(l.bet, s.line) };
}

/** Where the line is now for an open pick, and any big money on the game. */
export function liveFor(l: Linked, book: string | null | undefined) {
  const k = feedBook(book, l.game);
  const now = k ? sideLine(l.game.books[k].last, l.bet) : null;
  const m = l.game.money;
  const moneyTo = m?.spike && m.moneySide ? (m.moneySide === "home" ? l.game.home : l.game.away) : null;
  return { book: k, now, points: now ? linePoints(l.bet, now.line) : null, money: m?.spike ? { add: m.recentAdd ?? 0, hours: m.recentHours ?? 2, to: moneyTo } : null };
}

/** Games with a money burst that haven't tipped yet, soonest first. */
export const moneyMoves = (games: FeedGame[]) => games.filter((g) => !g.started && g.money?.spike).sort((a, b) => (a.tip ?? "").localeCompare(b.tip ?? ""));

/** "draftkings" → "DraftKings", any other feed book name capitalized. */
export const bookName = (k: string) => (k === "draftkings" ? "DraftKings" : k.charAt(0).toUpperCase() + k.slice(1));

/** Points beaten from a saved pick: its own number (from the text) against the saved closing number. */
export function pointsFromPick(p: Pick<PickRow, "pick"> & { close_line?: number | null }) {
  if (p.close_line == null) return null;
  const t = norm(p.pick);
  const ou = t.match(/ (over|under|o|u) ?(\d{2,3}(?:\.5)?) /);
  if (ou) return linePoints({ market: "total", side: ou[1].startsWith("o") ? "over" : "under", line: Number(ou[2]) }, p.close_line);
  if (/ (pk|pick em|pickem) /.test(t)) return linePoints({ market: "spread", side: "home", line: 0 }, p.close_line);
  const sp = t.match(/ ([+-]\d{1,2}(?:\.5)?) /);
  return sp ? linePoints({ market: "spread", side: "home", line: Number(sp[1]) }, p.close_line) : null;
}

/** Spreads and totals with a closing number: how often you beat it, and by how much on average. */
export function pointsSummary(picks: (Pick<PickRow, "pick"> & { close_line?: number | null })[]) {
  const xs = picks.map(pointsFromPick).filter((x): x is number => x != null);
  if (!xs.length) return null;
  const beat = xs.filter((x) => x > 0).length;
  return { count: xs.length, beat, share: Math.round((beat / xs.length) * 100), avg: Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10 };
}
