"use client";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { AREA_META } from "@/lib/areas";
import { startFocus, useFocus } from "@/components/focus/FocusTimer";
import { LENGTHS, clockOf } from "@/lib/focus";
import { formatClock } from "@/lib/time";
import { useDayItems, useNowMinutes, type DayItem } from "./Timeline";

/** Full-screen: only the current and next block. Made for an iPad on a stand. */
export function FocusMode({ onExit }: { onExit: () => void }) {
  const items = useDayItems().filter((i) => i.kind === "event" || i.task.status !== "done");
  const now = useNowMinutes() ?? 0;
  const { dayPlan, tasks } = useData();
  const [clock, setClock] = useState("");

  useEffect(() => {
    const tick = () =>
      setClock(new Date().toLocaleTimeString("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit" }));
    tick();
    const id = setInterval(tick, 10_000);
    return () => clearInterval(id);
  }, []);

  // Keep the screen awake while focusing (where supported).
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
    nav.wakeLock?.request("screen").then((l) => (lock = l)).catch(() => {});
    return () => {
      lock?.release().catch(() => {});
    };
  }, []);

  const current = items.find((i) => i.start <= now && now < i.end) ?? null;
  const next = items.find((i) => i.start > now) ?? null;
  const top3Left = (dayPlan?.top3 ?? []).map((id) => tasks.find((t) => t.id === id)).filter((t) => t && t.status !== "done");
  const f = useFocus();
  // What a focus timer would be on: the task happening now, else the next Top 3.
  const target = current?.kind === "task" ? current.task : (top3Left[0] ?? null);

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-10 bg-stone-50 p-8 dark:bg-stone-950">
      <div className="tnum text-7xl font-light tracking-tight md:text-8xl">{clock}</div>
      {f.run && f.left != null ? (
        <div className="w-full max-w-3xl rounded-3xl bg-green-700 p-8 text-white" role="timer" aria-label={`Focus: ${f.run.title}`}>
          <div className="mb-1 text-sm font-semibold uppercase tracking-widest text-green-100">Focusing on</div>
          <div className="text-4xl font-bold leading-tight md:text-5xl">{f.run.title}</div>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <span className={`tnum text-5xl font-light ${f.run.pausedAt ? "opacity-60" : ""}`}>{clockOf(f.left)}</span>
            <button className="min-h-11 rounded-xl bg-white/15 px-4" onClick={f.run.pausedAt ? f.resume : f.pause}>
              {f.run.pausedAt ? "Resume" : "Pause"}
            </button>
            <button className="min-h-11 rounded-xl bg-white/15 px-4" onClick={f.stop}>
              Stop &amp; log
            </button>
          </div>
        </div>
      ) : f.finished ? (
        <div className="flex flex-wrap items-center justify-center gap-3 text-xl" role="status">
          🎯 {f.finished.minutes} min on {f.finished.title} logged.
          <button className="btn-outline" onClick={f.clearFinished}>
            OK
          </button>
        </div>
      ) : (
        target && (
          <div className="flex flex-wrap items-center justify-center gap-2" role="group" aria-label="Start a focus timer">
            <span className="text-stone-500">🎯 Focus on {target.title}:</span>
            {LENGTHS.map((m) => (
              <button key={m} className="btn-outline min-h-11" onClick={() => startFocus({ id: target.id, title: target.title, area: target.area }, m)}>
                {m} min
              </button>
            ))}
          </div>
        )
      )}
      <Block label="Now" it={current} now={now} idle={top3Left[0]?.title ?? null} />
      <Block label="Next" it={next} now={now} idle={null} />
      <button onClick={onExit} className="btn-outline absolute right-6 top-[max(1.5rem,env(safe-area-inset-top))]">
        Exit focus
      </button>
    </div>
  );
}

function Block({ label, it, now, idle }: { label: "Now" | "Next"; it: DayItem | null; now: number; idle: string | null }) {
  return (
    <div className="w-full max-w-3xl">
      <div className="mb-2 text-sm font-semibold uppercase tracking-widest text-stone-500">{label}</div>
      {it ? (
        <div
          className={`rounded-3xl p-8 ${
            it.kind === "event" ? "bg-stone-200 text-stone-900 dark:bg-stone-800 dark:text-stone-100" : AREA_META[it.task.area].block
          }`}
        >
          <div className="text-4xl font-bold leading-tight md:text-5xl">{it.title}</div>
          <div className="tnum mt-3 text-xl opacity-80">
            {formatClock(it.start)} – {formatClock(it.end)}
            {label === "Now" && <span> · {it.end - now} min left</span>}
            {label === "Next" && <span> · in {it.start - now} min</span>}
          </div>
        </div>
      ) : (
        <div className="rounded-3xl border-2 border-dashed border-stone-300 p-8 text-2xl text-stone-400 dark:border-stone-700">
          {label === "Now" ? (idle ? `Open time. Top 3 next: ${idle}` : "Open time") : "Nothing else scheduled"}
        </div>
      )}
    </div>
  );
}
