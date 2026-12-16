"use client";
import { useCallback, useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { FOCUS_EVENT, FOCUS_KEY, clockOf, minutesToLog, remainingMs, type Running } from "@/lib/focus";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Area } from "@/lib/types";

const read = (): Running | null => {
  try {
    return JSON.parse(localStorage.getItem(FOCUS_KEY) ?? "null");
  } catch {
    return null;
  }
};
const write = (r: Running | null) => {
  if (r) localStorage.setItem(FOCUS_KEY, JSON.stringify(r));
  else localStorage.removeItem(FOCUS_KEY);
  window.dispatchEvent(new Event(FOCUS_EVENT));
};

/** Start a focus session (replaces one that's running without logging it). */
export function startFocus(t: { id: string | null; title: string; area: Area }, minutes: number) {
  write({ taskId: t.id, title: t.title, area: t.area, startedAt: Date.now(), minutes });
}

/** The running session, ticking once a second, plus pause / resume / stop (stop logs the minutes). */
export function useFocus() {
  const { userId } = useData();
  const [run, setRun] = useState<Running | null>(null);
  const [now, setNow] = useState(0);
  const [finished, setFinished] = useState<{ title: string; minutes: number; taskId: string | null } | null>(null);

  useEffect(() => {
    const load = () => {
      setRun(read());
      setNow(Date.now());
    };
    const t = setTimeout(load, 0);
    window.addEventListener(FOCUS_EVENT, load);
    window.addEventListener("storage", load);
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearTimeout(t);
      clearInterval(id);
      window.removeEventListener(FOCUS_EVENT, load);
      window.removeEventListener("storage", load);
    };
  }, []);

  const log = useCallback(
    async (r: Running, minutes: number) => {
      if (!userId) return;
      await supabaseBrowser()
        .from("focus_sessions")
        .insert({ user_id: userId, task_id: r.taskId, area: r.area, label: r.title.slice(0, 200), started_at: new Date(r.startedAt).toISOString(), minutes });
    },
    [userId],
  );

  const stop = useCallback(async () => {
    const r = read();
    if (!r) return;
    write(null);
    const m = minutesToLog(r, Date.now());
    await log(r, m);
    setFinished({ title: r.title, minutes: m, taskId: r.taskId });
  }, [log]);
  const cancel = () => write(null);
  const pause = () => {
    const r = read();
    if (r && !r.pausedAt) write({ ...r, pausedAt: Date.now() });
  };
  const resume = () => {
    const r = read();
    if (r?.pausedAt) write({ ...r, pausedMs: (r.pausedMs ?? 0) + Date.now() - r.pausedAt, pausedAt: null });
  };

  // Time's up (also when the app was closed while it ran): log it and say so.
  const left = run && now ? remainingMs(run, now) : null;
  useEffect(() => {
    if (left !== 0 || !run) return;
    // Only one screen logs it: whoever sees it first clears it.
    const r = read();
    if (!r || r.startedAt !== run.startedAt) return;
    write(null);
    void log(r, r.minutes);
    const t = setTimeout(() => setFinished({ title: r.title, minutes: r.minutes, taskId: r.taskId }), 0);
    try {
      navigator.vibrate?.([200, 100, 200]);
      const ctx = new AudioContext();
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.15, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);
      o.connect(g).connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + 0.8);
    } catch {}
    return () => clearTimeout(t);
  }, [left, run, log]);

  return { run, left, finished, clearFinished: () => setFinished(null), stop, cancel, pause, resume };
}

/** The pill at the bottom while a session runs, on every screen; and a "nice work" when it ends. */
export function FocusPill() {
  const f = useFocus();
  const { setDone } = useData();
  if (f.finished)
    return (
      <div className="fixed inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md flex-wrap items-center gap-2 rounded-2xl bg-stone-900 px-4 py-3 text-white shadow-lg md:bottom-6 dark:bg-stone-100 dark:text-stone-900" role="status">
        <span className="min-w-0 flex-1">
          🎯 {f.finished.minutes} min on <strong>{f.finished.title}</strong> logged.
        </span>
        {f.finished.taskId && (
          <button
            className="min-h-10 rounded-lg bg-white/15 px-3 text-sm font-medium dark:bg-stone-900/10"
            onClick={() => {
              void setDone(f.finished!.taskId!, true);
              f.clearFinished();
            }}
          >
            Mark it done
          </button>
        )}
        <button className="min-h-10 rounded-lg px-3 text-sm" onClick={f.clearFinished}>
          Close
        </button>
      </div>
    );
  if (!f.run || f.left == null) return null;
  const paused = !!f.run.pausedAt;
  return (
    <div
      className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] left-3 z-30 flex max-w-[calc(100%-6rem)] items-center gap-1 rounded-full bg-stone-900 py-1 pl-4 pr-1 text-white shadow-lg md:bottom-6 md:left-6 xl:left-66 dark:bg-stone-100 dark:text-stone-900"
      role="timer"
      aria-label={`Focus: ${f.run.title}, ${clockOf(f.left)} left${paused ? ", paused" : ""}`}
    >
      <span className="min-w-0 truncate text-sm">🎯 {f.run.title}</span>
      <span className={`tnum ml-1 text-sm font-semibold ${paused ? "opacity-60" : ""}`}>{clockOf(f.left)}</span>
      <button className="min-h-10 min-w-10 rounded-full text-sm hover:bg-white/10" onClick={paused ? f.resume : f.pause} aria-label={paused ? "Resume focus" : "Pause focus"}>
        {paused ? "▶" : "❚❚"}
      </button>
      <button className="min-h-10 rounded-full px-3 text-sm font-medium hover:bg-white/10" onClick={f.stop}>
        Stop
      </button>
    </div>
  );
}
