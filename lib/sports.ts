// Sports: fantasy leagues, contests & pools, picks, and the season's totals. Pure functions.
// Owner-only data. Never sent to Claude, except a screenshot the person picks to read.
import { NOT_SPENDING, num, type Txn } from "./money";
import { merchantKey } from "./money-merchants";

export type Platform = "sleeper" | "espn" | "yahoo" | "other";
export const PLATFORMS: { id: Platform; label: string }[] = [
  { id: "sleeper", label: "Sleeper" },
  { id: "espn", label: "ESPN" },
  { id: "yahoo", label: "Yahoo" },
  { id: "other", label: "Other" },
];

export type League = {
  id: string;
  platform: Platform;
  ext_id: string | null;
  name: string;
  season: number;
  team_name: string | null;
  teams: number | null;
  wins: number;
  losses: number;
  ties: number;
  points_for: number | null;
  points_against: number | null;
  rank: number | null;
  status: string | null;
  draft_at: string | null;
  week: number | null;
  entry_fee: number | null;
  winnings: number | null;
  note: string | null;
  archived: boolean;
  updated_at?: string | null;
};
export type Week = { id?: string; league_id: string; week: number; my_score: number | null; opp_name: string | null; opp_score: number | null };

export type PickKind = "straight" | "parlay" | "prop" | "future" | "other";
export type Result = "pending" | "won" | "lost" | "push" | "cashout";
export type PickRow = {
  id: string;
  placed_on: string;
  event_at: string | null;
  sport: string | null;
  event: string;
  pick: string;
  kind: PickKind;
  odds: number | null;
  stake: number;
  result: Result;
  payout: number | null;
  book: string | null;
  note: string | null;
  /** What paid for it: your own cash, or a bonus / free bet from the app (its stake isn't yours and doesn't come back). */
  funding?: Funding;
  live?: boolean;
};
export type Funding = "cash" | "bonus";
export const PICK_KINDS: { id: PickKind; label: string }[] = [
  { id: "straight", label: "Straight" },
  { id: "parlay", label: "Parlay" },
  { id: "prop", label: "Prop" },
  { id: "future", label: "Future" },
  { id: "other", label: "Other" },
];

export type ContestKind = "pickem" | "bracket" | "survivor" | "dfs" | "other";
export type Contest = {
  id: string;
  name: string;
  kind: ContestKind;
  sport: string | null;
  entry_fee: number | null;
  deadline: string | null;
  status: "open" | "active" | "done";
  standing: string | null;
  winnings: number | null;
  note: string | null;
};
export const CONTEST_KINDS: { id: ContestKind; label: string }[] = [
  { id: "pickem", label: "Pick'em" },
  { id: "bracket", label: "Bracket" },
  { id: "survivor", label: "Survivor" },
  { id: "dfs", label: "Daily fantasy" },
  { id: "other", label: "Other" },
];

export const SPORTS = ["NFL", "College football", "NBA", "College basketball", "MLB", "NHL", "Golf", "Soccer", "UFC", "Other"];

const r2 = (n: number) => Math.round(n * 100) / 100;

// ---- Picks ----------------------------------------------------------------------------------------

/** American odds → decimal (+150 → 2.5, -110 → 1.909…). */
export function decimalOdds(odds: number) {
  return odds > 0 ? 1 + odds / 100 : 1 + 100 / -odds;
}
/** What a winning pick returns in total (stake included). */
export const toWin = (stake: number, odds: number | null) => (odds == null ? null : r2(stake * decimalOdds(odds)));
/** What a winning bonus bet pays: the profit only. */
export const bonusWin = (stake: number, odds: number | null) => (odds == null ? 0 : r2(stake * decimalOdds(odds) - stake));
/** The payout to save when a pick is marked won and no amount was typed. */
export const wonPayout = (p: Pick<PickRow, "stake" | "odds" | "funding">) => (p.funding === "bonus" ? bonusWin(p.stake, p.odds) : toWin(p.stake, p.odds));

/** Profit or loss on a settled pick (0 while pending). A win with no payout entered uses the odds. */
export function pickNet(p: PickRow) {
  const stake = num(p.stake);
  // A bonus bet costs you nothing, and payout is just what came back (the app keeps the stake).
  if (p.funding === "bonus") return p.result === "won" ? r2(p.payout != null ? num(p.payout) : bonusWin(stake, p.odds)) : p.result === "cashout" ? r2(num(p.payout)) : 0;
  switch (p.result) {
    case "won":
      return r2((p.payout != null ? num(p.payout) : (toWin(stake, p.odds) ?? stake)) - stake);
    case "lost":
      return -stake;
    case "cashout":
      return r2(num(p.payout) - stake);
    default:
      return 0;
  }
}

/** Totals for picks placed in [from, to] (YYYY-MM-DD, inclusive). */
export function pickStats(picks: PickRow[], from = "0000-01-01", to = "9999-12-31") {
  const list = picks.filter((p) => p.placed_on >= from && p.placed_on <= to);
  const settled = list.filter((p) => p.result !== "pending");
  const won = settled.filter((p) => p.result === "won").length;
  const lost = settled.filter((p) => p.result === "lost").length;
  const push = settled.filter((p) => p.result === "push").length;
  const cash = settled.filter((p) => p.funding !== "bonus");
  const bonus = settled.filter((p) => p.funding === "bonus");
  const live = settled.filter((p) => p.live);
  // Your own money only: bonus stakes weren't yours.
  const staked = r2(cash.reduce((s, p) => s + num(p.stake), 0));
  const net = r2(settled.reduce((s, p) => s + pickNet(p), 0));
  const tally = (xs: PickRow[]) => ({
    count: xs.length,
    won: xs.filter((p) => p.result === "won").length,
    lost: xs.filter((p) => p.result === "lost").length,
    net: r2(xs.reduce((s, p) => s + pickNet(p), 0)),
    staked: r2(xs.reduce((s, p) => s + num(p.stake), 0)),
  });
  const pending = list.filter((p) => p.result === "pending");
  const bySport = new Map<string, { net: number; count: number }>();
  for (const p of settled) {
    const k = p.sport || "Other";
    const b = bySport.get(k) ?? { net: 0, count: 0 };
    bySport.set(k, { net: r2(b.net + pickNet(p)), count: b.count + 1 });
  }
  return {
    count: list.length,
    won,
    lost,
    push,
    staked,
    net,
    // Return on your own cash: bonus winnings would make it look better than it is.
    roi: staked ? Math.round((cash.reduce((s, p) => s + pickNet(p), 0) / staked) * 1000) / 10 : null,
    winRate: won + lost ? Math.round((won / (won + lost)) * 100) : null,
    pending: pending.length,
    pendingStake: r2(pending.reduce((s, p) => s + num(p.stake), 0)),
    bySport: [...bySport.entries()].map(([sport, v]) => ({ sport, ...v })).sort((a, b) => b.count - a.count),
    cash: tally(cash),
    bonus: tally(bonus),
    live: tally(live),
  };
}

/** Winnings vs what you've banked: what's still sitting in the apps (and could go back in). */
export function bankView(picks: PickRow[], banked: number) {
  const up = pickStats(picks).net;
  const b = r2(Math.max(0, banked));
  return { up, banked: b, inApps: r2(Math.max(0, up - b)) };
}

/** Your own cash staked in a month (YYYY-MM), pending included: what the monthly amount compares against. Bonus bets don't count. */
export const stakedIn = (picks: PickRow[], ym: string) =>
  r2(picks.filter((p) => p.placed_on.startsWith(ym) && p.funding !== "bonus").reduce((s, p) => s + num(p.stake), 0));

/** Net by month for the last n months, oldest first. */
export function netByMonth(picks: PickRow[], today: string, n = 6) {
  const [y, m] = today.slice(0, 7).split("-").map(Number);
  return Array.from({ length: n }, (_, i) => {
    const ym = new Date(Date.UTC(y, m - 1 - (n - 1 - i), 1)).toISOString().slice(0, 7);
    return { month: ym, net: pickStats(picks, `${ym}-01`, `${ym}-31`).net };
  });
}

// ---- Season ---------------------------------------------------------------------------------------

/** A year's totals across fantasy, contests and picks: fees, winnings, picks net, and the bottom line. */
export function seasonTotals(year: number, leagues: League[], contests: Contest[], picks: PickRow[]) {
  const ls = leagues.filter((l) => l.season === year);
  const cs = contests.filter((c) => (c.deadline ?? "").startsWith(String(year)) || (!c.deadline && c.status !== "done"));
  const fantasy = { fees: r2(ls.reduce((s, l) => s + num(l.entry_fee), 0)), won: r2(ls.reduce((s, l) => s + num(l.winnings), 0)) };
  const pools = { fees: r2(cs.reduce((s, c) => s + num(c.entry_fee), 0)), won: r2(cs.reduce((s, c) => s + num(c.winnings), 0)) };
  const p = pickStats(picks, `${year}-01-01`, `${year}-12-31`);
  const total = r2(fantasy.won - fantasy.fees + pools.won - pools.fees + p.net);
  return { fantasy, pools, picks: p, total };
}

// ---- Fantasy --------------------------------------------------------------------------------------

export const record = (l: Pick<League, "wins" | "losses" | "ties">) => `${l.wins}-${l.losses}${l.ties ? `-${l.ties}` : ""}`;

/** Standings rank: wins, then ties, then points for. */
export function rankOf<T extends { wins: number; ties: number; fpts: number }>(rows: T[], mine: T) {
  const sorted = [...rows].sort((a, b) => b.wins - a.wins || b.ties - a.ties || b.fpts - a.fpts);
  return sorted.indexOf(mine) + 1;
}

type SleeperRoster = { roster_id: number; owner_id: string | null; co_owners?: string[] | null; settings?: Record<string, number | undefined> | null };
type SleeperUser = { user_id: string; display_name?: string; metadata?: { team_name?: string } | null };
type SleeperMatchup = { roster_id: number; matchup_id: number | null; points?: number | null };
const pts = (s: Record<string, number | undefined> | null | undefined, k: string) => (s?.[k] ?? 0) + (s?.[`${k}_decimal`] ?? 0) / 100;

/**
 * Your team in a Sleeper league: record, points, standings rank, and a week's matchup (when given).
 * Null when you have no roster in it.
 */
export function sleeperTeam(me: string, rosters: SleeperRoster[], users: SleeperUser[], matchups: SleeperMatchup[] | null) {
  const mine = rosters.find((r) => r.owner_id === me || (r.co_owners ?? []).includes(me));
  if (!mine) return null;
  const nameOf = (r: SleeperRoster | undefined) => {
    const u = users.find((x) => x.user_id === r?.owner_id);
    return u?.metadata?.team_name || u?.display_name || null;
  };
  const rows = rosters.map((r) => ({ r, wins: r.settings?.wins ?? 0, ties: r.settings?.ties ?? 0, fpts: pts(r.settings, "fpts") }));
  const my = rows.find((x) => x.r === mine)!;
  let week: Omit<Week, "league_id" | "week"> | null = null;
  const m = matchups?.find((x) => x.roster_id === mine.roster_id);
  if (m) {
    const opp = m.matchup_id == null ? undefined : matchups!.find((x) => x.matchup_id === m.matchup_id && x.roster_id !== mine.roster_id);
    const oppRoster = rosters.find((r) => r.roster_id === opp?.roster_id);
    week = { my_score: r2(m.points ?? 0), opp_name: nameOf(oppRoster), opp_score: opp ? r2(opp.points ?? 0) : null };
  }
  return {
    team_name: nameOf(mine),
    wins: my.wins,
    losses: mine.settings?.losses ?? 0,
    ties: my.ties,
    points_for: r2(my.fpts),
    points_against: r2(pts(mine.settings, "fpts_against")),
    rank: rankOf(rows, my),
    teams: rosters.length,
    week,
  };
}

// ---- Money ----------------------------------------------------------------------------------------

const SITES = /\b(draftkings|draft kings|fanduel|fan duel|betmgm|caesars sportsbook|espn bet|espnbet|fanatics|hard rock bet|bet365|betrivers|underdog|prizepicks|sleeper|yahoo fantasy|pointsbet)\b/;
export const SPORTS_CATEGORIES = /bet|fantasy|gambl|sportsbook/i;

/** Card rooms and casinos: kept out of Money lists along with sportsbooks (not counted as sports money). */
const GAMBLING = /poker|casino|lotter/i;

/**
 * Charges that stay out of every Money list, recap and export: sportsbooks, fantasy sites, poker and casinos,
 * and anything on a betting account. They still count in totals where a total is shown.
 */
export function isPrivateCharge(t: Pick<Txn, "description" | "category" | "account">, bettingAccounts?: Set<string>) {
  const cat = t.category ?? "";
  if (SITES.test(merchantKey(t.description ?? ""))) return true;
  if (!NOT_SPENDING.has(cat) && (SPORTS_CATEGORIES.test(cat) || GAMBLING.test(cat))) return true;
  return !!t.account && !!bettingAccounts?.has(t.account);
}

/** Money transactions with sportsbooks and fantasy sites (by merchant or a betting/fantasy category). */
export function sportsCharges(txns: Txn[]) {
  return txns.filter((t) => SITES.test(merchantKey(t.description)) || (!NOT_SPENDING.has(t.category) && SPORTS_CATEGORIES.test(t.category)));
}

/** Deposits out and withdrawals back in [from, to], from Money. */
export function sportsMoney(txns: Txn[], from: string, to: string) {
  const list = sportsCharges(txns).filter((t) => t.posted_on >= from && t.posted_on <= to);
  const out = r2(list.filter((t) => num(t.amount) < 0).reduce((s, t) => s - num(t.amount), 0));
  const back = r2(list.filter((t) => num(t.amount) > 0).reduce((s, t) => s + num(t.amount), 0));
  return { out, back, net: r2(back - out), count: list.length };
}

// ---- Screenshots ----------------------------------------------------------------------------------

export type FantasyShot = {
  league: string | null;
  team: string | null;
  wins: number | null;
  losses: number | null;
  ties: number | null;
  rank: number | null;
  teams: number | null;
  points_for: number | null;
  points_against: number | null;
  week: number | null;
  my_score: number | null;
  opp_name: string | null;
  opp_score: number | null;
};
const int = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? Math.round(v) : null);
const dec = (v: unknown, hi: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= hi ? r2(v) : null);
const str = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);

export function validateFantasyShot(x: unknown): FantasyShot | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const out: FantasyShot = {
    league: str(o.league, 100),
    team: str(o.team, 100),
    wins: int(o.wins, 0, 30),
    losses: int(o.losses, 0, 30),
    ties: int(o.ties, 0, 30),
    rank: int(o.rank, 1, 64),
    teams: int(o.teams, 2, 64),
    points_for: dec(o.points_for, 100000),
    points_against: dec(o.points_against, 100000),
    week: int(o.week, 0, 25),
    my_score: dec(o.my_score, 1000),
    opp_name: str(o.opp_name, 100),
    opp_score: dec(o.opp_score, 1000),
  };
  return Object.values(out).some((v) => v != null) ? out : null;
}

export type SlipShot = Pick<PickRow, "event" | "pick" | "kind" | "odds" | "stake" | "result" | "payout" | "book" | "sport"> & {
  placed_on: string | null;
  event_at: string | null;
  funding: Funding;
  live: boolean;
};

export function validateSlips(xs: unknown, today: string): SlipShot[] {
  if (!Array.isArray(xs)) return [];
  const out: SlipShot[] = [];
  for (const x of xs.slice(0, 50)) {
    if (!x || typeof x !== "object") continue;
    const o = x as Record<string, unknown>;
    const event = str(o.event, 200);
    const pick = str(o.pick, 200);
    const stake = dec(o.stake, 1_000_000);
    if (!event || !pick || !stake) continue;
    const odds = typeof o.odds === "number" && Number.isFinite(o.odds) && (o.odds >= 100 || o.odds <= -100) ? Math.round(o.odds) : null;
    const result = (["pending", "won", "lost", "push", "cashout"] as const).find((r) => r === o.result) ?? "pending";
    const kind = PICK_KINDS.find((k) => k.id === o.kind)?.id ?? "straight";
    const date = typeof o.placed_on === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.placed_on) && o.placed_on <= today ? o.placed_on : null;
    const at = typeof o.event_at === "string" && !Number.isNaN(Date.parse(o.event_at)) ? new Date(o.event_at).toISOString() : null;
    const funding: Funding = o.funding === "bonus" ? "bonus" : "cash";
    out.push({ event, pick, kind, odds, stake, result, payout: dec(o.payout, 10_000_000), book: str(o.book, 40), sport: str(o.sport, 30), placed_on: date, event_at: at, funding, live: o.live === true });
  }
  return out;
}
