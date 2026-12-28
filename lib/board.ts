// "Pick from the board" on Picks: upcoming games (and props) to tap instead of typing a pick out.
// Pure. Sources: your own model's feed (college basketball, NBA, NFL, NHL) or ESPN's public scoreboard.
import { feedBook, type FeedGame } from "./cbb-link";
import type { PickKind } from "./sports";

export type BoardLines = {
  homeSpread: number | null;
  homeSpreadOdds: number | null;
  awaySpreadOdds: number | null;
  total: number | null;
  overOdds: number | null;
  underOdds: number | null;
  mlHome: number | null;
  mlAway: number | null;
};
export type BoardProp = { player: string; label: string; line: number; over: number | null; under: number | null };
export type BoardGame = {
  id: string;
  /** Life Hub's sport name (SPORTS). */
  sport: string;
  start: string | null;
  home: string;
  away: string;
  /** A tournament or card with no single matchup (golf, some soccer). */
  title?: string;
  lines: BoardLines | null;
  props: BoardProp[];
};
export type Board = { games: BoardGame[]; source: "model" | "espn"; book: string | null; at: string | null };

/** ESPN scoreboard paths for each sport (several leagues for soccer). */
export const ESPN_PATHS: Record<string, string[]> = {
  NFL: ["football/nfl"],
  "College football": ["football/college-football"],
  NBA: ["basketball/nba"],
  "College basketball": ["basketball/mens-college-basketball"],
  MLB: ["baseball/mlb"],
  NHL: ["hockey/nhl"],
  Golf: ["golf/pga"],
  Soccer: ["soccer/eng.1", "soccer/usa.1", "soccer/esp.1", "soccer/uefa.champions"],
  UFC: ["mma/ufc"],
};
export const BOARD_SPORTS = Object.keys(ESPN_PATHS);
/** Sports your model's feed covers (lines from your book; props for the pro leagues). */
export const MODEL_PRO: Record<string, "nba" | "nfl" | "nhl"> = { NBA: "nba", NFL: "nfl", NHL: "nhl" };

const num = (v: unknown) => {
  const n = typeof v === "string" ? (v.trim().toUpperCase() === "EVEN" ? 100 : Number(v)) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : null;
};
const odds = (v: unknown) => {
  const n = num(v);
  return n != null && Math.abs(n) >= 100 ? Math.round(n) : null;
};
const nul = <T>(v: T | undefined | null) => (v === undefined ? null : v);

type EspnTeam = { homeAway?: string; team?: { displayName?: string; shortDisplayName?: string; abbreviation?: string }; athlete?: { displayName?: string } };
type EspnOdds = {
  details?: string;
  overUnder?: number;
  spread?: number;
  overOdds?: number;
  underOdds?: number;
  homeTeamOdds?: { moneyLine?: number; spreadOdds?: number };
  awayTeamOdds?: { moneyLine?: number; spreadOdds?: number };
};
type EspnComp = { id?: string; date?: string; competitors?: EspnTeam[]; odds?: EspnOdds[]; status?: { type?: { state?: string } } };
type EspnEvent = { id?: string; date?: string; name?: string; shortName?: string; competitions?: EspnComp[]; status?: { type?: { state?: string } } };

const teamName = (c: EspnTeam | undefined) => c?.team?.shortDisplayName || c?.team?.displayName || c?.athlete?.displayName || "";

/** The home spread from ESPN's "KC -3.5" line (the favorite's abbreviation), else its spread field. */
function espnHomeSpread(o: EspnOdds, home: EspnTeam | undefined, away: EspnTeam | undefined): number | null {
  const d = (o.details ?? "").trim();
  if (/^even$/i.test(d) || /\bpk\b|pick/i.test(d)) return 0;
  const m = d.match(/^(\S+)\s+([+-]?\d+(?:\.\d+)?)$/);
  if (m) {
    const v = Math.abs(Number(m[2]));
    if (m[1] === home?.team?.abbreviation) return -v;
    if (m[1] === away?.team?.abbreviation) return v;
  }
  return num(o.spread);
}

/** Games that haven't started from an ESPN scoreboard (one matchup per competition; golf as one event). */
export function parseEspn(feed: unknown, sport: string, now = Date.now()): BoardGame[] {
  const events = ((feed as { events?: EspnEvent[] })?.events ?? []).filter((e) => e && typeof e === "object");
  const out: BoardGame[] = [];
  for (const e of events) {
    const comps = e.competitions ?? [];
    const pairs = comps.filter((c) => (c.competitors?.length ?? 0) === 2);
    if (!pairs.length) {
      // A tournament (golf) or anything without a matchup: the event itself.
      const start = e.date ?? null;
      if (e.status?.type?.state && e.status.type.state !== "pre" && sport !== "Golf") continue;
      if (e.name) out.push({ id: `espn-${e.id ?? e.name}`, sport, start, home: "", away: "", title: e.name, lines: null, props: [] });
      continue;
    }
    for (const c of pairs) {
      const state = c.status?.type?.state ?? e.status?.type?.state;
      const start = c.date ?? e.date ?? null;
      if (state && state !== "pre") continue;
      if (!state && start && Date.parse(start) < now) continue;
      const home = c.competitors!.find((x) => x.homeAway === "home") ?? c.competitors![0];
      const away = c.competitors!.find((x) => x !== home)!;
      const o = c.odds?.[0];
      const lines: BoardLines | null = o
        ? {
            homeSpread: espnHomeSpread(o, home, away),
            homeSpreadOdds: odds(o.homeTeamOdds?.spreadOdds),
            awaySpreadOdds: odds(o.awayTeamOdds?.spreadOdds),
            total: num(o.overUnder),
            overOdds: odds(o.overOdds),
            underOdds: odds(o.underOdds),
            mlHome: odds(o.homeTeamOdds?.moneyLine),
            mlAway: odds(o.awayTeamOdds?.moneyLine),
          }
        : null;
      out.push({ id: `espn-${c.id ?? e.id}`, sport, start, home: teamName(home), away: teamName(away), lines, props: [] });
    }
  }
  return out.sort((a, b) => (a.start ?? "").localeCompare(b.start ?? ""));
}

/** College basketball from your model's feed: games not started, lines at your book (else DraftKings). */
export function fromCbbFeed(games: FeedGame[], book: string | null | undefined): BoardGame[] {
  return games
    .filter((g) => !g.started)
    .map((g) => {
      const k = feedBook(book, g);
      const l = k ? g.books[k].last : null;
      return {
        id: `cbb-${g.id}`,
        sport: "College basketball",
        start: g.tip,
        home: g.home,
        away: g.away,
        lines: l ? { homeSpread: l.homeSpread, homeSpreadOdds: l.homeSpreadOdds, awaySpreadOdds: l.awaySpreadOdds, total: l.total, overOdds: l.overOdds, underOdds: l.underOdds, mlHome: l.mlHome, mlAway: l.mlAway } : null,
        props: [],
      };
    })
    .sort((a, b) => (a.start ?? "").localeCompare(b.start ?? ""));
}

type ProGame = { away: string; home: string; start: string; homeSpread?: number; homeSpreadOdds?: number; awaySpreadOdds?: number; total?: number; overOdds?: number; underOdds?: number; mlHome?: number; mlAway?: number; props?: { player: string; label: string; line: number; over?: number; under?: number }[] };

/** NBA / NFL / NHL from your model's feed: main lines and player props. */
export function fromProFeed(games: ProGame[], sport: string, now = Date.now()): BoardGame[] {
  return games
    .filter((g) => g && g.home && g.away && (!g.start || Date.parse(g.start) > now))
    .map((g) => ({
      id: `pro-${sport}-${g.away}-${g.home}-${g.start}`,
      sport,
      start: g.start ?? null,
      home: g.home,
      away: g.away,
      lines: { homeSpread: nul(g.homeSpread), homeSpreadOdds: nul(g.homeSpreadOdds), awaySpreadOdds: nul(g.awaySpreadOdds), total: nul(g.total), overOdds: nul(g.overOdds), underOdds: nul(g.underOdds), mlHome: nul(g.mlHome), mlAway: nul(g.mlAway) },
      props: (g.props ?? []).map((p) => ({ player: p.player, label: p.label, line: p.line, over: nul(p.over), under: nul(p.under) })),
    }))
    .sort((a, b) => (a.start ?? "").localeCompare(b.start ?? ""));
}

export type BoardOption = { group: "Spread" | "Moneyline" | "Total" | "Props"; pick: string; odds: number | null; kind: PickKind; player?: string };

const sg = (n: number) => (n === 0 ? "pk" : n > 0 ? `+${n}` : `${n}`);

/** Every bet you can tap on a game: both spreads, both moneylines, over/under, then props. */
export function boardOptions(g: BoardGame): BoardOption[] {
  const o: BoardOption[] = [];
  const l = g.lines;
  if (l && g.home && g.away) {
    if (l.homeSpread != null) {
      o.push({ group: "Spread", pick: `${g.away} ${sg(-l.homeSpread)}`, odds: l.awaySpreadOdds, kind: "straight" });
      o.push({ group: "Spread", pick: `${g.home} ${sg(l.homeSpread)}`, odds: l.homeSpreadOdds, kind: "straight" });
    }
    if (l.mlAway != null || l.mlHome != null) {
      o.push({ group: "Moneyline", pick: `${g.away} ML`, odds: l.mlAway, kind: "straight" });
      o.push({ group: "Moneyline", pick: `${g.home} ML`, odds: l.mlHome, kind: "straight" });
    }
    if (l.total != null) {
      o.push({ group: "Total", pick: `Over ${l.total}`, odds: l.overOdds, kind: "straight" });
      o.push({ group: "Total", pick: `Under ${l.total}`, odds: l.underOdds, kind: "straight" });
    }
  }
  for (const p of g.props) {
    if (p.over != null) o.push({ group: "Props", pick: `${p.player} over ${p.line} ${p.label}`, odds: p.over, kind: "prop", player: p.player });
    if (p.under != null) o.push({ group: "Props", pick: `${p.player} under ${p.line} ${p.label}`, odds: p.under, kind: "prop", player: p.player });
  }
  return o;
}

export const gameTitle = (g: BoardGame) => g.title ?? `${g.away} at ${g.home}`;

/** What a tapped game (and bet) fills in on the pick form. */
export function boardFill(g: BoardGame, opt: BoardOption | null) {
  return {
    event: gameTitle(g),
    sport: g.sport,
    event_at: g.start,
    ...(opt ? { pick: opt.pick, kind: opt.kind, odds: opt.odds } : {}),
  };
}

/** Search a board by team, player or event name (all words must match). */
export function searchBoard(games: BoardGame[], q: string) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return games;
  return games.filter((g) => {
    const hay = `${gameTitle(g)} ${g.props.map((p) => p.player).join(" ")}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/** ESPN scoreboard date range: today through the next 6 days, as YYYYMMDD-YYYYMMDD. */
export function espnDates(today: string) {
  const d = new Date(`${today}T12:00:00Z`);
  const end = new Date(d);
  end.setUTCDate(end.getUTCDate() + 6);
  const f = (x: Date) => x.toISOString().slice(0, 10).replace(/-/g, "");
  return `${f(d)}-${f(end)}`;
}

/** Today through six days out, one YYYYMMDD per day. */
export function espnDays(today: string) {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(`${today}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    return d.toISOString().slice(0, 10).replace(/-/g, "");
  });
}
