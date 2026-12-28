"use client";
// Your own college basketball model on the Picks page: closing lines filled in, the line now on open picks,
// and big money moves. Picks page only; owner-only. The feed comes through /api/sports/cbb (server-side key).
import { useEffect, useMemo, useRef, useState } from "react";
import { bookName, closeFor, linkPick, liveFor, moneyMoves, type FeedGame } from "@/lib/cbb-link";
import type { PickRow } from "@/lib/sports";
import { usd } from "./parts";
import type { SportsApi } from "./useSports";

export type CbbFeed = { configured: boolean; games: FeedGame[]; error: string | null };
const OFF: CbbFeed = { configured: false, games: [], error: null };

/** The feed, read once when the Picks page opens. Off (no error) when it isn't set up for this account. */
export function useCbbFeed(): CbbFeed {
  const [feed, setFeed] = useState<CbbFeed>(OFF);
  useEffect(() => {
    let live = true;
    void fetch("/api/sports/cbb")
      .then(async (r) => ({ ok: r.ok, body: (await r.json().catch(() => ({}))) as { configured?: boolean; games?: FeedGame[]; error?: string } }))
      .then(({ ok, body }) => {
        if (!live) return;
        setFeed({ configured: !!body.configured, games: ok && Array.isArray(body.games) ? body.games : [], error: body.configured && !ok ? (body.error ?? "Couldn't reach your model.") : null });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return feed;
}

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);
const pts = (n: number) => `${Math.abs(n)} pt${Math.abs(n) === 1 ? "" : "s"}`;

/**
 * Once a linked game has started, fill in the closing odds (and number) on picks that don't have them.
 * Runs once per page load; picks you typed a closing price on are left alone.
 */
export function useAutoClose(api: SportsApi, games: FeedGame[]) {
  const done = useRef(false);
  const todo = useMemo(
    () =>
      api.picks
        .filter((p) => p.close_odds == null && p.kind === "straight")
        .map((p) => {
          const l = linkPick(p, games);
          const c = l ? closeFor(l, p.book) : null;
          return c ? { id: p.id, close_odds: c.closeOdds, close_line: c.closeLine } : null;
        })
        .filter((x): x is { id: string; close_odds: number; close_line: number | null } => !!x),
    [api.picks, games],
  );
  useEffect(() => {
    if (done.current || !todo.length || !api.promosReady) return;
    done.current = true;
    void api.run(async (sb) => {
      for (const t of todo) {
        const { error } = await sb
          .from("sports_picks")
          .update({ close_odds: t.close_odds, ...(api.closeLineReady ? { close_line: t.close_line } : {}) })
          .eq("id", t.id);
        if (error) return { error };
      }
      return { error: null };
    });
  }, [todo, api]);
  return todo.length;
}

/** Under an open pick: where the line is now at your book, and big money on the game. */
export function CbbLine({ p, games }: { p: PickRow; games: FeedGame[] }) {
  const l = linkPick(p, games);
  if (!l) return null;
  const v = liveFor(l, p.book);
  if (l.game.started && !v.money) return null;
  const now = v.now;
  return (
    <p className="text-xs text-stone-500" aria-label={`Model: ${p.pick}`}>
      {now && v.book && !l.game.started && (
        <span>
          Now {now.line != null ? `${signed(now.line)} ` : ""}
          {now.odds != null ? `(${signed(now.odds)})` : ""} at {bookName(v.book)}
          {v.points != null && v.points !== 0 && <span className={v.points > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}> · {v.points > 0 ? `you're ${pts(v.points)} better` : `${pts(v.points)} worse than now`}</span>}
        </span>
      )}
      {v.money && (
        <span className="block font-medium text-amber-700 dark:text-amber-400">
          💰 {usd(Math.round(v.money.add / 100) * 100)} in the last {Math.round(v.money.hours)} h{v.money.to ? `, toward ${v.money.to}` : ""}
        </span>
      )}
    </p>
  );
}

/** Games about to tip with a burst of money in the last few hours. Information, not a play. */
export function MoneyMoves({ games, today }: { games: FeedGame[]; today: string }) {
  const list = moneyMoves(games).slice(0, 5);
  if (!list.length) return null;
  const when = (tip: string | null) =>
    tip ? new Date(tip).toLocaleString("en-US", { timeZone: "America/Chicago", ...(tip.slice(0, 10) === today ? {} : { weekday: "short" }), hour: "numeric", minute: "2-digit" }) : "";
  return (
    <section className="card space-y-2 p-4 text-sm" aria-label="Money moves">
      <h2 className="font-semibold">💰 Money moves</h2>
      <ul className="space-y-1.5">
        {list.map((g) => {
          const m = g.money!;
          const to = m.moneySide === "home" ? g.home : m.moneySide === "away" ? g.away : null;
          return (
            <li key={g.id}>
              <span className="font-medium">
                {g.away} at {g.home}
              </span>{" "}
              <span className="text-stone-500">· {when(g.tip)}</span>
              <span className="tnum block text-stone-600 dark:text-stone-400">
                {usd(Math.round((m.recentAdd ?? 0) / 100) * 100)} in the last {Math.round(m.recentHours ?? 2)} h{to ? `, pushing toward ${to}` : ""}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-stone-500">From your model&apos;s Polymarket feed. Big money moves the line; chasing it after the move rarely pays.</p>
    </section>
  );
}
