"use client";
import Link from "next/link";
import { TodayGames } from "./DailyGames";
import { useDailyGames } from "./usePlay";

/** Today: the daily games, which are done, and streaks. */
export function PlayTile() {
  const d = useDailyGames();
  if (!d.loaded) return null;
  if (d.active.length === 0) {
    if (d.games.length) return null; // all hidden on purpose
    return (
      <Link href="/play" className="card flex min-h-14 items-center justify-between border-dashed px-4 text-stone-600 dark:text-stone-400">
        <span>🎮 Set up your daily games: Wordle, Connections, the Mini…</span>
        <span aria-hidden>→</span>
      </Link>
    );
  }
  return <TodayGames d={d} compact />;
}
