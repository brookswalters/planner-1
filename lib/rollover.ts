// Picks: rollover (bonus wagering left to finish), bankroll and unit size. Pure; Sports page only, never sent to Claude.
import { isBonus, pickNet, type PickRow } from "@/lib/sports";
import { addDays, daysBetween } from "@/lib/time";

export type Rollover = {
  id: string;
  book: string;
  total: number;
  done_before: number;
  counted_from: string;
  ends_on: string;
  min_odds: number | null;
  parlays_count: boolean;
  /** Bonus funds in the balance: lost if you stop. */
  bonus_amount: number | null;
  /** Your own money in the balance: yours to take out if you stop. */
  locked_cash?: number | null;
  status: "active" | "done" | "dropped";
  note: string | null;
};

/** A pick, with when it was logged (bets logged after a rollover update count on top of it). */
export type LoggedPick = PickRow & { created_at?: string | null };

/** The book's cut on a standard −110 bet: about 4.5% of what you bet, on average, over time. */
export const HOLD = 0.0455;
/** A bet size of about 5% of the balance: a bad run rarely empties it before the rollover is done. */
export const SAFE_SHARE = 0.05;

const r2 = (n: number) => Math.round(n * 100) / 100;
const sameBook = (a: string | null | undefined, b: string) => {
  const x = (a ?? "").trim().toLowerCase();
  const y = b.trim().toLowerCase();
  return !!x && (x.includes(y) || y.includes(x));
};

/** Why a bet at the rollover's book doesn't count toward it, or null if it does. */
export function notCounted(r: Pick<Rollover, "min_odds" | "parlays_count">, p: PickRow): string | null {
  if (p.funding === "bonus") return "free bet";
  if (!r.parlays_count && p.kind === "parlay") return "parlay";
  if (r.min_odds != null) {
    if (p.odds == null) return "no odds logged";
    if (p.odds < r.min_odds) return `odds shorter than ${r.min_odds > 0 ? "+" : ""}${r.min_odds}`;
  }
  if (p.result === "push" || p.result === "cashout") return p.result === "push" ? "push" : "cashed out";
  return null;
}

/**
 * How much a settled bet adds to a rollover: a loss counts what you bet; a win counts what you bet or what
 * you won, whichever is smaller (so a −200 winner of $20 adds $10). Pushes and cash-outs add nothing.
 */
export function rolloverCredit(p: PickRow) {
  if (p.result === "lost") return p.stake;
  if (p.result !== "won") return 0;
  const won = pickNet(p);
  return won > 0 ? r2(Math.min(p.stake, won)) : p.stake;
}

/** Where a rollover stands: done and left, days left, a pace to finish, and what finishing likely costs. */
export function rolloverView(r: Rollover, picks: LoggedPick[], today: string) {
  const mine = picks.filter((p) => sameBook(p.book, r.book) && (p.created_at ?? `${p.placed_on}T23:59:59Z`) > r.counted_from && p.placed_on <= r.ends_on);
  const counted = mine.filter((p) => (p.result === "won" || p.result === "lost") && !notCounted(r, p));
  const pending = mine.filter((p) => p.result === "pending" && !notCounted(r, p));
  const skipped = mine.filter((p) => p.result !== "pending" && notCounted(r, p)).map((p) => ({ pick: p, why: notCounted(r, p)! }));
  const done = r2(Math.min(r.total, r.done_before + counted.reduce((s, p) => s + rolloverCredit(p), 0)));
  const left = r2(Math.max(0, r.total - done));
  const daysLeft = Math.max(0, daysBetween(today, r.ends_on) + 1); // today counts
  const pendingStake = r2(pending.reduce((s, p) => s + p.stake, 0));
  /** Counted wins that added less than their stake (favorites), and how much less. */
  const shortWins = counted.filter((p) => p.result === "won" && rolloverCredit(p) < p.stake);
  const shortBy = r2(shortWins.reduce((s, p) => s + p.stake - rolloverCredit(p), 0));
  const cost = r2(left * HOLD);
  // With the balance split known: stop now vs finish (on average), and a bet size that keeps a bad run from emptying it first.
  const net = r2(counted.reduce((s, p) => s + pickNet(p), 0));
  const balance = r.locked_cash != null && r.bonus_amount != null ? r2(r.locked_cash + r.bonus_amount + net) : null;
  const finishAbout = balance == null ? null : r2(Math.max(0, balance - cost));
  const safeBet = balance == null || left <= 0 ? null : Math.max(1, Math.floor((balance * SAFE_SHARE) / 5) * 5 || Math.floor(balance * SAFE_SHARE));
  const betsLeft = safeBet ? Math.ceil(left / safeBet) : null;
  return {
    balance,
    /** What you could take out if you stopped, as of your last update. */
    walkAway: r.locked_cash ?? null,
    /** Roughly what you'd have to take out after finishing, on average. */
    finishAbout,
    safeBet,
    betsLeft,
    betsPerDay: betsLeft != null && daysLeft ? Math.ceil(betsLeft / daysLeft) : null,
    done,
    left,
    pct: Math.round((done / r.total) * 100),
    daysLeft,
    perDay: daysLeft ? r2(left / daysLeft) : left,
    pendingStake,
    shortWins: shortWins.length,
    shortBy,
    /** Expected losses on what's left, at standard −110 lines. */
    cost,
    /** Finishing likely costs more than the bonus is worth. */
    notWorthIt: r.bonus_amount != null && cost > r.bonus_amount,
    expired: today > r.ends_on && left > 0,
    finished: left <= 0,
    counted,
    skipped,
  };
}

/** Bankroll now: what you set aside, plus or minus your own-cash results since. */
export function bankrollNow(start: number, since: string | null, picks: LoggedPick[]) {
  const after = picks.filter((p) => !isBonus(p.funding) && p.result !== "pending" && (!since || (p.created_at ?? `${p.placed_on}T23:59:59Z`) > since));
  return r2(start + after.reduce((s, p) => s + pickNet(p), 0));
}

/** One unit: a percent of the bankroll. It shrinks when the bankroll drops, and doesn't grow past what you set until you raise it. */
export const unitSize = (start: number, now: number, pct: number) => Math.max(1, Math.round((Math.max(0, Math.min(start, now)) * pct) / 100));

/** How many units a stake is (one decimal). */
export const unitsOf = (stake: number, unit: number) => Math.round((stake / unit) * 10) / 10;

/** The last day a rollover with `days` days runs, from today. */
export const endsAfter = (today: string, days: number) => addDays(today, Math.max(0, days - 1));

/** Odds ranges for the year view. */
export function oddsBand(odds: number | null): string {
  if (odds == null) return "No odds logged";
  if (odds <= -200) return "Big favorites (−200 or shorter)";
  if (odds < 0) return "Favorites (−199 to −101)";
  if (odds < 200) return "Even to +199";
  return "Long shots (+200 and up)";
}
