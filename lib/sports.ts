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
  /** Where you're at (after the league payouts SQL; missing before it). */
  stage?: Stage | null;
  /** You collect and pay out this league's money. */
  holds_money?: boolean;
};
export type Week = { id?: string; league_id: string; week: number; my_score: number | null; opp_name: string | null; opp_score: number | null };

export type PickKind = "straight" | "parlay" | "prop" | "future" | "pickem" | "other";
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
  /** What paid for it: your own cash, a free bet (its stake isn't yours and doesn't come back), or bonus funds that pay back like cash. */
  funding?: Funding;
  live?: boolean;
  /** The price when the game started: did you beat the market's final number? */
  close_odds?: number | null;
  /** Your side's closing spread or total (filled from your model's feed). */
  close_line?: number | null;
};
/** cash: your money. bonus: a free bet (the stake doesn't come back). bonus_cash: bonus funds that pay back like cash (stake returns on a win). */
export type Funding = "cash" | "bonus" | "bonus_cash";
/** Paid with bonus money of either kind: not your cash. */
export const isBonus = (f: Funding | null | undefined) => f === "bonus" || f === "bonus_cash";
export const PICK_KINDS: { id: PickKind; label: string }[] = [
  { id: "straight", label: "Straight" },
  { id: "parlay", label: "Parlay" },
  { id: "prop", label: "Prop" },
  { id: "future", label: "Future" },
  { id: "pickem", label: "Pick'em" },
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
  // Bonus funds that pay back like cash: the win is the profit; a loss or push costs you nothing.
  if (p.funding === "bonus_cash") return p.result === "won" ? r2((p.payout != null ? num(p.payout) : (toWin(stake, p.odds) ?? stake)) - stake) : p.result === "cashout" ? r2(Math.max(0, num(p.payout) - stake)) : 0;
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
  const cash = settled.filter((p) => !isBonus(p.funding));
  const bonus = settled.filter((p) => isBonus(p.funding));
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
  r2(picks.filter((p) => p.placed_on.startsWith(ym) && !isBonus(p.funding)).reduce((s, p) => s + num(p.stake), 0));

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
    const funding: Funding = o.funding === "bonus" || o.funding === "bonus_cash" ? o.funding : "cash";
    out.push({ event, pick, kind, odds, stake, result, payout: dec(o.payout, 10_000_000), book: str(o.book, 40), sport: str(o.sport, 30), placed_on: date, event_at: at, funding, live: o.live === true });
  }
  return out;
}

// ---- League payouts: where you're at, what's locked in, money you hold ----

export type Stage = "regular" | "semifinal" | "final" | "third_place" | "out" | "first" | "second" | "third";
export const STAGES: { id: Stage; label: string; short: string }[] = [
  { id: "regular", label: "Regular season", short: "Regular season" },
  { id: "semifinal", label: "Semifinal", short: "In the semifinal" },
  { id: "final", label: "Final", short: "In the final" },
  { id: "third_place", label: "3rd-place game", short: "In the 3rd-place game" },
  { id: "out", label: "Out", short: "Out" },
  { id: "first", label: "Won it (1st)", short: "Won it" },
  { id: "second", label: "Finished 2nd", short: "Finished 2nd" },
  { id: "third", label: "Finished 3rd", short: "Finished 3rd" },
];
export const stageLabel = (s: Stage | null | undefined) => STAGES.find((x) => x.id === s)?.short ?? null;

/** One payout row: a place (1st, 2nd…) or an extra payment (place null, with a label). */
export type Payout = {
  id: string;
  league_id: string;
  place: number | null;
  label: string | null;
  amount: number;
  paid_to: string | null;
  is_me: boolean;
  paid_on: string | null;
};

/** Places you can still finish, by stage. null = not known yet (regular season or no stage). */
export function possiblePlaces(stage: Stage | null | undefined): number[] | null {
  switch (stage) {
    case "semifinal":
      return [1, 2, 3, 4];
    case "final":
      return [1, 2];
    case "third_place":
      return [3, 4];
    case "first":
      return [1];
    case "second":
      return [2];
    case "third":
      return [3];
    case "out":
      return [];
    default:
      return null;
  }
}

const ofLeague = (l: Pick<League, "id">, payouts: Payout[]) => payouts.filter((p) => p.league_id === l.id);
/** What a place pays in a league (no row: $0). */
export const placePays = (rows: Payout[], place: number) => rows.find((p) => p.place === place)?.amount ?? 0;

/** The least you'll get from here: the smallest payout across the places you can still finish. null when not known. */
export function lockedIn(l: Pick<League, "id" | "stage">, payouts: Payout[]): number | null {
  const places = possiblePlaces(l.stage);
  if (places == null) return null;
  if (!places.length) return 0;
  const rows = ofLeague(l, payouts);
  return Math.min(...places.map((p) => placePays(rows, p)));
}

/** The most you can still win: the largest payout across the places you can still finish. null when not known. */
export function canStillWin(l: Pick<League, "id" | "stage">, payouts: Payout[]): number | null {
  const places = possiblePlaces(l.stage);
  if (places == null) return null;
  if (!places.length) return 0;
  const rows = ofLeague(l, payouts);
  return Math.max(...places.map((p) => placePays(rows, p)));
}

/** Leagues where you hold the money: every unpaid payout that isn't yours, less what you've locked in
 *  (your own share stays with you). Once a row is marked as yours it's already left out, so nothing more comes off. */
export function mostToSend(leagues: Pick<League, "id" | "stage" | "holds_money">[], payouts: Payout[]): number {
  let total = 0;
  for (const l of leagues) {
    if (!l.holds_money) continue;
    const rows = ofLeague(l, payouts);
    const owed = rows.filter((p) => !p.paid_on && !p.is_me).reduce((s, p) => s + p.amount, 0);
    const mine = rows.some((p) => p.is_me) ? 0 : (lockedIn(l, payouts) ?? 0);
    total += Math.max(0, owed - mine);
  }
  return Math.round(total * 100) / 100;
}

/** League money you hold, less the most you'd send out. Negative: you're short. null if you haven't said what you hold. */
export const spare = (cash: number | null | undefined, toSend: number) => (cash == null ? null : Math.round((cash - toSend) * 100) / 100);

/** Place payouts added up (extra payments left out), to compare with buy-in × teams. */
export const placesTotal = (rows: Payout[]) => rows.filter((p) => p.place != null).reduce((s, p) => s + p.amount, 0);

/** "Pays $200 / $75 / $25 + $50 extra", or null with no payouts. */
export function payoutLine(rows: Payout[]): string | null {
  const places = rows.filter((p) => p.place != null).sort((a, b) => a.place! - b.place!);
  const extra = rows.filter((p) => p.place == null).reduce((s, p) => s + p.amount, 0);
  if (!places.length && !extra) return null;
  const d = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
  const parts = [places.length ? `Pays ${places.map((p) => d(p.amount)).join(" / ")}` : null, extra ? `${places.length ? "+ " : ""}${d(extra)} extra` : null];
  return parts.filter(Boolean).join(" ");
}

/** The stage that means you finished in a place: first → 1, second → 2, third → 3. */
export const finishedPlace = (s: Stage | null | undefined) => (s === "first" ? 1 : s === "second" ? 2 : s === "third" ? 3 : null);
