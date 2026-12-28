"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useData } from "@/components/DataProvider";
import { num, type Txn } from "@/lib/money";
import type { BalanceRow, BookRow, MoveRow } from "@/lib/books";
import type { Promo } from "@/lib/picks-smart";
import type { Rollover } from "@/lib/rollover";
import { sportsCharges, type Contest, type League, type Payout, type PickRow, type Week } from "@/lib/sports";
import { addDays } from "@/lib/time";
import { supabaseBrowser } from "@/lib/supabase/client";

export type SportsSettings = { sleeper_username: string | null; sleeper_user_id: string | null; synced_at: string | null; pick_limit: number | null; banked: number; league_cash: number | null; bankroll: number | null; bankroll_since: string | null; unit_pct: number };
type Data = {
  loaded: boolean;
  ready: boolean;
  /** The bonus/cash, live and banked update has been run. */
  extras: boolean;
  /** The league payouts update has been run (stages, payouts, money you hold). */
  payoutsReady: boolean;
  payouts: Payout[];
  /** The rollover and bankroll update has been run. */
  rolloverReady: boolean;
  rollovers: Rollover[];
  /** The book balances update has been run. */
  booksReady: boolean;
  balances: BalanceRow[];
  /** Sportsbook links, hidden books, bonus inside balances, deposits and withdrawals. */
  sportsbooksReady: boolean;
  books: BookRow[];
  moves: MoveRow[];
  /** Promos, closing odds and pick'em entries: later again. */
  promosReady: boolean;
  /** Books that run a tab (can go below $0): later again. */
  tabsReady: boolean;
  /** The tab limit update has been run. */
  limitReady: boolean;
  /** The closing-number update has been run (sports_picks.close_line). */
  closeLineReady: boolean;
  promos: Promo[];
  settings: SportsSettings | null;
  leagues: League[];
  weeks: Week[];
  picks: PickRow[];
  contests: Contest[];
  /** Sportsbook and fantasy site transactions from Money (empty without Money). */
  charges: Txn[];
};
const EMPTY: Data = { loaded: false, ready: true, extras: false, payoutsReady: false, payouts: [], rolloverReady: false, rollovers: [], booksReady: false, balances: [], sportsbooksReady: false, books: [], moves: [], promosReady: false, promos: [], tabsReady: false, limitReady: false, closeLineReady: false, settings: null, leagues: [], weeks: [], picks: [], contests: [], charges: [] };
const n = (v: unknown) => (v == null ? null : Number(v));

/** Everything on the Sports page. Owner-only; never sent to Claude (only a screenshot you pick). */
export function useSports() {
  const [supabase] = useState(supabaseBrowser);
  const { userId, today } = useData();
  const [data, setData] = useState<Data>(EMPTY);
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (!userId) return;
    const k = ++seq.current;
    const since = addDays(today, -800);
    const [sR, lR, wR, pR, cR, tR, xR, yR, zR, rR, bR, kR, oR, mR, gR, qR, aR, dR, eR] = await Promise.all([
      supabase.from("sports_settings").select("sleeper_username, sleeper_user_id, synced_at, pick_limit").maybeSingle(),
      supabase.from("fantasy_leagues").select("*").order("season", { ascending: false }).order("name"),
      supabase.from("fantasy_weeks").select("league_id, week, my_score, opp_name, opp_score").order("week"),
      supabase.from("sports_picks").select("*").gte("placed_on", since).order("placed_on", { ascending: false }).order("created_at", { ascending: false }).limit(2000),
      supabase.from("sports_contests").select("*").order("deadline", { ascending: true, nullsFirst: false }).order("created_at"),
      supabase.from("transactions").select("id, posted_on, description, amount, category, account").gte("posted_on", addDays(today, -400)).limit(5000),
      // Bonus/cash, live and banked came in a later update: work without them until it's run.
      supabase.from("sports_settings").select("banked").maybeSingle(),
      // League payouts came later still: the page works without them too.
      supabase.from("fantasy_payouts").select("id, league_id, place, label, amount, paid_to, is_me, paid_on").order("place", { ascending: true, nullsFirst: false }).order("created_at"),
      supabase.from("sports_settings").select("league_cash").maybeSingle(),
      // Rollover and bankroll: later again.
      supabase.from("sports_rollovers").select("*").order("created_at", { ascending: false }),
      supabase.from("sports_settings").select("bankroll, bankroll_since, unit_pct").maybeSingle(),
      // What's in each app: later again.
      supabase.from("sports_balances").select("id, book, balance, as_of, created_at").order("as_of", { ascending: false }).limit(2000),
      // Sportsbooks (links, hidden), deposits/withdrawals and bonus in balances: later again.
      supabase.from("sports_books").select("id, name, url, hidden").order("name"),
      supabase.from("sports_moves").select("id, book, kind, amount, on_date, note, created_at").order("on_date", { ascending: false }).limit(2000),
      supabase.from("sports_balances").select("id, bonus").limit(2000),
      supabase.from("sports_promos").select("id, book, kind, title, amount, expires_on, used_on, note").order("expires_on", { ascending: true, nullsFirst: false }).limit(500),
      supabase.from("sports_books").select("id, tab, settle_dow, settle_at, free_play_pct"),
      supabase.from("sports_books").select("id, credit_limit"),
      supabase.from("sports_picks").select("close_line").limit(1),
    ]);
    if (k !== seq.current) return;
    if (sR.error && /sports_settings/.test(sR.error.message)) return setData({ ...EMPTY, loaded: true, ready: false });
    setData({
      loaded: true,
      ready: true,
      extras: !xR.error,
      payoutsReady: !yR.error && !zR.error,
      rolloverReady: !rR.error && !bR.error,
      rollovers: rR.error
        ? []
        : ((rR.data ?? []) as Rollover[]).map((r) => ({ ...r, total: num(r.total), done_before: num(r.done_before), bonus_amount: n(r.bonus_amount) })),
      booksReady: !kR.error,
      balances: kR.error
        ? []
        : ((kR.data ?? []) as BalanceRow[]).map((b) => {
            const bonus = gR.error ? null : (gR.data ?? []).find((x) => x.id === b.id)?.bonus;
            return { ...b, balance: num(b.balance), bonus: bonus == null ? null : num(bonus) };
          }),
      sportsbooksReady: !oR.error && !mR.error && !gR.error,
      tabsReady: !aR.error,
      limitReady: !dR.error,
      closeLineReady: !eR.error,
      books: oR.error
        ? []
        : ((oR.data ?? []) as BookRow[]).map((b) => {
            const t = aR.error ? null : (aR.data ?? []).find((x) => x.id === b.id);
            return { ...b, tab: !!t?.tab, settle_dow: t?.settle_dow ?? null, settle_at: t?.settle_at == null ? null : num(t.settle_at), free_play_pct: t?.free_play_pct == null ? null : num(t.free_play_pct), credit_limit: (() => { const l = dR.error ? null : (dR.data ?? []).find((x) => x.id === b.id); return l?.credit_limit == null ? null : num(l.credit_limit); })() };
          }),
      promosReady: !qR.error,
      promos: qR.error ? [] : ((qR.data ?? []) as Promo[]).map((p) => ({ ...p, amount: p.amount == null ? null : num(p.amount) })),
      moves: mR.error ? [] : ((mR.data ?? []) as MoveRow[]).map((m) => ({ ...m, amount: num(m.amount) })),
      payouts: yR.error ? [] : ((yR.data ?? []) as Payout[]).map((p) => ({ ...p, amount: num(p.amount) })),
      settings: sR.data
        ? { ...(sR.data as SportsSettings), pick_limit: n(sR.data.pick_limit), banked: num(xR.data?.banked ?? 0), league_cash: zR.error ? null : n(zR.data?.league_cash),
            bankroll: bR.error ? null : n(bR.data?.bankroll),
            bankroll_since: bR.error ? null : (bR.data?.bankroll_since ?? null),
            unit_pct: bR.error ? 1 : num(bR.data?.unit_pct ?? 1),
          }
        : null,
      leagues: ((lR.data ?? []) as League[]).map((l) => ({ ...l, points_for: n(l.points_for), points_against: n(l.points_against), entry_fee: n(l.entry_fee), winnings: n(l.winnings) })),
      weeks: ((wR.data ?? []) as Week[]).map((w) => ({ ...w, my_score: n(w.my_score), opp_score: n(w.opp_score) })),
      picks: ((pR.data ?? []) as PickRow[]).map((p) => ({ ...p, stake: num(p.stake), payout: n(p.payout), close_odds: p.close_odds ?? null, close_line: p.close_line == null ? null : Number(p.close_line) })),
      contests: ((cR.data ?? []) as Contest[]).map((c) => ({ ...c, entry_fee: n(c.entry_fee), winnings: n(c.winnings) })),
      charges: sportsCharges(((tR.data ?? []) as Txn[]).map((t) => ({ ...t, amount: num(t.amount) }))),
    });
  }, [supabase, userId, today]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  /** Run a write; reload after. Returns an error message or null. */
  const run = useCallback(
    async (fn: (sb: typeof supabase) => PromiseLike<{ error: { message: string } | null }>) => {
      const { error } = await fn(supabase);
      await load();
      return error ? error.message : null;
    },
    [supabase, load],
  );

  return { ...data, reload: load, run, supabase, userId, today };
}
export type SportsApi = ReturnType<typeof useSports>;
