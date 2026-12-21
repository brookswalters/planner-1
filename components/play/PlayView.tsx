"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CARD_GAMES } from "@/lib/golf-db";
import type { DailyGame } from "@/lib/play";
import { DailySetup, GameSheet, GameStatsList, TodayGames } from "./DailyGames";
import { useDailyGames, useVideoGames } from "./usePlay";
import { GameBoard, MinecraftCard } from "./VideoGames";

type Tab = "daily" | "video" | "cards";
const TABS: Tab[] = ["daily", "video", "cards"];

export function PlayView() {
  const [tab, setTab] = useState<Tab>("daily");
  // ?tab=cards opens that tab (the back link from a card game uses it).
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    const id = setTimeout(() => {
      if (TABS.includes(t as Tab)) setTab(t as Tab);
    }, 0);
    return () => clearTimeout(id);
  }, []);
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Play</h1>
      <div className="-mx-1 flex gap-1 overflow-x-auto px-1" role="tablist" aria-label="Play sections">
        {(
          [
            ["daily", "Daily games"],
            ["video", "Video games"],
            ["cards", "Card games"],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`btn shrink-0 px-3 text-sm sm:px-4 sm:text-base ${tab === id ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "text-stone-600 dark:text-stone-400"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "daily" ? <Daily /> : tab === "video" ? <Video /> : <Cards />}
    </div>
  );
}

function Daily() {
  const d = useDailyGames();
  const [edit, setEdit] = useState<Partial<DailyGame> | null>(null);
  if (!d.loaded) return <p className="text-stone-500">Loading…</p>;
  if (d.games.length === 0) return <DailySetup d={d} />;
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_1fr] lg:items-start">
      <div className="space-y-3">
        <TodayGames d={d} />
        <button className="btn-outline w-full" onClick={() => setEdit({ category: "other" })}>
          Add a daily game
        </button>
        <p className="text-xs text-stone-500">Found a new daily on X, or made one? Add its link and one example result.</p>
      </div>
      <GameStatsList d={d} onEdit={setEdit} />
      {edit && <GameSheet d={d} game={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function Video() {
  const v = useVideoGames();
  if (!v.loaded) return <p className="text-stone-500">Loading…</p>;
  return (
    <div className="space-y-4">
      <MinecraftCard v={v} />
      <GameBoard v={v} />
    </div>
  );
}

function Cards() {
  return (
    <div className="space-y-3">
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="Card games">
        {CARD_GAMES.map((g) => (
          <li key={g.id}>
            <Link href={`/play/cards/${g.id}`} className="card flex h-full gap-3 p-4 hover:border-stone-400 dark:hover:border-stone-600">
              <span className="text-3xl" aria-hidden>
                {g.emoji}
              </span>
              <span>
                <span className="block font-semibold">{g.title}</span>
                <span className="block text-sm text-stone-500">{g.blurb}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="text-xs text-stone-500">Golf scores sync with your person. Swoop and the trainer save on this device.</p>
    </div>
  );
}
