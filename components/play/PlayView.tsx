"use client";
import { useState } from "react";
import type { DailyGame } from "@/lib/play";
import { DailySetup, GameSheet, GameStatsList, TodayGames } from "./DailyGames";
import { useDailyGames, useVideoGames } from "./usePlay";
import { GameBoard, MinecraftCard } from "./VideoGames";

type Tab = "daily" | "video";

export function PlayView() {
  const [tab, setTab] = useState<Tab>("daily");
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Play</h1>
      <div className="flex gap-1" role="tablist" aria-label="Play sections">
        {(
          [
            ["daily", "Daily games"],
            ["video", "Video games"],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`btn px-4 ${tab === id ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "text-stone-600 dark:text-stone-400"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "daily" ? <Daily /> : <Video />}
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
