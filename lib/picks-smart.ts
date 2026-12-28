// Picks: where you win and lose, a check before you place a pick, the closing line, promos and the week.
// Picks page only; owner-only; never sent to Claude.
import { decimalOdds, isBonus, pickNet, stakedIn, type PickRow } from "@/lib/sports";
import { addDays } from "@/lib/time";

const r2 = (n: number) => Math.round(n * 100) / 100;
const num = (n: unknown) => Number(n) || 0;

/** Fewer settled picks than this in a group: say so instead of drawing a conclusion. */
export const SMALL = 10;

// ---- Odds -------------------------------------------------------------------------------------------

/** The win rate a price needs to break even (implied probability), 0–1. */
export const breakEven = (odds: number) => (odds > 0 ? 100 / (odds + 100) : -odds / (-odds + 100));

/** A pick'em payout multiplier (3-pick at 6x) as American odds, and back. */
export function multToOdds(mult: number): number | null {
  if (!Number.isFinite(mult) || mult <= 1) return null;
  const o = mult >= 2 ? Math.round((mult - 1) * 100) : Math.round(-100 / (mult - 1));
  return o >= 100 || o <= -100 ? o : null;
}
export const oddsToMult = (odds: number) => Math.round(decimalOdds(odds) * 100) / 100;

// ---- Where you win and lose ------------------------------------------------------------------------

export type Group = { label: string; count: number; won: number; lost: number; net: number; staked: number; roi: number | null; small: boolean };

const KIND: Record<string, string> = { straight: "Straight bets", parlay: "Parlays", prop: "Props", future: "Futures", pickem: "Pick'em", other: "Other" };

export function oddsRange(odds: number | null): string {
  if (odds == null) return "No odds logged";
  if (odds <= -200) return "Big favorites (−200+)";
  if (odds < 0) return "Favorites (−101 to −199)";
  if (odds < 200) return "Even to +199";
  if (odds < 500) return "+200 to +499";
  return "Long shots (+500+)";
}

function group(picks: PickRow[], key: (p: PickRow) => string): Group[] {
  const m = new Map<string, PickRow[]>();
  for (const p of picks) {
    if (p.result === "pending") continue;
    const k = key(p);
    m.set(k, [...(m.get(k) ?? []), p]);
  }
  return [...m.entries()]
    .map(([label, xs]) => {
      const cash = xs.filter((p) => !isBonus(p.funding));
      const staked = r2(cash.reduce((s, p) => s + num(p.stake), 0));
      return {
        label,
        count: xs.length,
        won: xs.filter((p) => p.result === "won").length,
        lost: xs.filter((p) => p.result === "lost").length,
        net: r2(xs.reduce((s, p) => s + pickNet(p), 0)),
        staked,
        roi: staked ? Math.round((cash.reduce((s, p) => s + pickNet(p), 0) / staked) * 1000) / 10 : null,
        small: xs.length < SMALL,
      };
    })
    .sort((a, b) => b.net - a.net);
}

/** Net, record and return by kind of bet, sport, price, live or not. Plus the biggest leaks and strengths with enough picks to mean something. */
export function whereYouWin(picks: PickRow[]) {
  const sections = [
    { title: "Kind of bet", rows: group(picks, (p) => KIND[p.kind] ?? "Other") },
    { title: "Sport", rows: group(picks, (p) => p.sport || "No sport") },
    { title: "Price", rows: group(picks, (p) => oddsRange(p.odds)) },
    { title: "When", rows: group(picks, (p) => (p.live ? "Live" : "Before the game")) },
  ].filter((s) => s.rows.length > 1);
  const all = sections.flatMap((s) => s.rows.map((r) => ({ ...r, section: s.title })));
  const leaks = all.filter((r) => r.count >= 5 && r.net < 0).sort((a, b) => a.net - b.net).slice(0, 3);
  const strengths = all.filter((r) => r.count >= 5 && r.net > 0).sort((a, b) => b.net - a.net).slice(0, 2);
  return { sections, leaks, strengths };
}

// ---- Closing line -----------------------------------------------------------------------------------

/** How much better your price was than the close, in win-probability points (+ = you beat it). */
export function clvPoints(p: Pick<PickRow, "odds" | "kind"> & { close_odds?: number | null }) {
  if (p.odds == null || p.close_odds == null) return null;
  return Math.round((breakEven(p.close_odds) - breakEven(p.odds)) * 1000) / 10;
}

export function clvSummary(picks: (PickRow & { close_odds?: number | null })[]) {
  const pts = picks.map(clvPoints).filter((x): x is number => x != null);
  if (!pts.length) return null;
  const beat = pts.filter((x) => x > 0).length;
  return { count: pts.length, beat, share: Math.round((beat / pts.length) * 100), avg: Math.round((pts.reduce((s, x) => s + x, 0) / pts.length) * 10) / 10 };
}

// ---- A check before you place a pick ----------------------------------------------------------------

export type Check = { tone: "info" | "warn"; text: string };

/**
 * What to know about a pick before saving it: the win rate the price needs, a month over the limit,
 * piling in after losses today, and how this kind of bet has gone for you.
 */
export function pickCheck(opts: {
  picks: PickRow[];
  today: string;
  stake: number | null;
  odds: number | null;
  kind: string;
  bonus: boolean;
  limit: number | null;
  editingId?: string;
}): Check[] {
  const { stake, odds, kind, bonus, limit, today } = opts;
  const picks = opts.picks.filter((p) => p.id !== opts.editingId);
  const out: Check[] = [];
  if (odds != null && Math.abs(odds) >= 100) out.push({ tone: "info", text: `Needs to hit ${Math.round(breakEven(odds) * 1000) / 10}% of the time to break even at ${odds > 0 ? "+" : ""}${odds}.` });
  if (stake && !bonus && limit) {
    const after = r2(stakedIn(picks, today.slice(0, 7)) + stake);
    if (after > limit) out.push({ tone: "warn", text: `This takes the month to $${after.toLocaleString()} of your $${limit.toLocaleString()} amount.` });
  }
  if (stake && !bonus) {
    const todays = picks.filter((p) => p.placed_on === today);
    const lostToday = todays.filter((p) => p.result === "lost" && !isBonus(p.funding));
    const lostAmt = r2(lostToday.reduce((s, p) => s + num(p.stake), 0));
    const usual = median(picks.filter((p) => !isBonus(p.funding)).slice(0, 40).map((p) => num(p.stake)));
    if (lostToday.length >= 2 && usual != null && stake > usual * 1.5)
      out.push({ tone: "warn", text: `Down $${lostAmt.toLocaleString()} today on ${lostToday.length} picks, and this is bigger than your usual $${usual.toLocaleString()}. Chasing?` });
  }
  const mine = whereYouWin(picks).sections.find((s) => s.title === "Kind of bet")?.rows.find((r) => r.label === KIND[kind]);
  if (mine && mine.count >= SMALL && mine.net < 0)
    out.push({ tone: "warn", text: `${mine.label} have gone ${mine.won}-${mine.lost} for you (−$${Math.abs(mine.net).toLocaleString()}).` });
  return out;
}

function median(xs: number[]) {
  if (xs.length < 5) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

// ---- Promos -----------------------------------------------------------------------------------------

export type Promo = {
  id: string;
  book: string;
  kind: "bonus_bet" | "boost" | "deposit_match" | "other";
  title: string;
  amount: number | null;
  expires_on: string | null;
  used_on: string | null;
  note: string | null;
};
export const PROMO_KINDS: { id: Promo["kind"]; label: string }[] = [
  { id: "bonus_bet", label: "Bonus bet" },
  { id: "boost", label: "Odds boost" },
  { id: "deposit_match", label: "Deposit match" },
  { id: "other", label: "Other" },
];

/** Promos you can still use, soonest to expire first; ones with no date last. Expired ones drop off. */
export function livePromos(promos: Promo[], today: string) {
  return promos
    .filter((p) => !p.used_on && (!p.expires_on || p.expires_on >= today))
    .sort((a, b) => (a.expires_on ?? "9999").localeCompare(b.expires_on ?? "9999"));
}
export const daysLeft = (p: Promo, today: string) => (p.expires_on ? Math.round((Date.parse(p.expires_on) - Date.parse(today)) / 86400000) : null);

// ---- The week --------------------------------------------------------------------------------------

/** Monday of the week a day falls in. */
export function weekStart(day: string) {
  const d = new Date(`${day}T12:00:00Z`).getUTCDay();
  return addDays(day, -((d + 6) % 7));
}

/** This week so far: net, record, in units, the worst group, and what needs doing. */
export function weekCheck(opts: {
  picks: PickRow[];
  today: string;
  unit: number | null;
  promos: Promo[];
  books: { book: string; asOf: string | null; hidden: boolean; open: number }[];
}) {
  const from = weekStart(opts.today);
  const week = opts.picks.filter((p) => p.placed_on >= from && p.placed_on <= opts.today);
  const settled = week.filter((p) => p.result !== "pending");
  const net = r2(settled.reduce((s, p) => s + pickNet(p), 0));
  const lastFrom = addDays(from, -7);
  const lastNet = r2(opts.picks.filter((p) => p.placed_on >= lastFrom && p.placed_on < from && p.result !== "pending").reduce((s, p) => s + pickNet(p), 0));
  const worst = whereYouWin(week).sections.flatMap((s) => s.rows).filter((r) => r.net < 0).sort((a, b) => a.net - b.net)[0] ?? null;
  const expiring = livePromos(opts.promos, opts.today).filter((p) => (daysLeft(p, opts.today) ?? 99) <= 3);
  const stale = opts.books.filter((b) => !b.hidden && b.asOf && b.asOf < addDays(opts.today, -7)).map((b) => b.book);
  return {
    from,
    count: week.length,
    won: settled.filter((p) => p.result === "won").length,
    lost: settled.filter((p) => p.result === "lost").length,
    net,
    units: opts.unit ? Math.round((net / opts.unit) * 10) / 10 : null,
    lastNet,
    worst,
    expiring,
    stale,
  };
}
