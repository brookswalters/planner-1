"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { countOn, isOn, routinesNow, streak } from "@/lib/habits";
import { ctMinutesOf, formatClock } from "@/lib/time";
import { useHabits } from "./useHabits";

function useNow() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(ctMinutesOf(new Date()));
    const t = setTimeout(tick, 0);
    const id = setInterval(tick, 60_000);
    return () => {
      clearTimeout(t);
      clearInterval(id);
    };
  }, []);
  return now;
}

/** Today: today's habits as tap-to-check chips (a count like water goes up one per tap), plus a routine when it's time. */
export function HabitsTile() {
  const hb = useHabits();
  const now = useNow();
  if (!hb.loaded || !hb.ready) return null;
  const todays = hb.habits.filter((h) => isOn(h, hb.today));
  const routines = now == null ? [] : routinesNow(hb.routines, hb.steps, hb.done, hb.today, now);
  if (!todays.length && !routines.length) return null;
  const doneCount = todays.filter((h) => countOn(hb.checks, h.id, hb.today) >= h.target).length;
  return (
    <>
      {routines.map((r) => {
        const steps = hb.steps.filter((s) => s.routine_id === r.id);
        const left = steps.filter((s) => !hb.done.has(s.id)).length;
        return (
          <section key={r.id} className="card p-4" aria-label={r.name}>
            <div className="mb-1 flex items-baseline justify-between gap-2">
              <h2 className="font-semibold">{r.name}</h2>
              <span className="tnum text-sm text-stone-500">
                {formatClock(Number(r.at.slice(0, 2)) * 60 + Number(r.at.slice(3, 5)))} · {left} left
              </span>
            </div>
            <ul className="divide-y divide-stone-100 dark:divide-stone-800">
              {steps.map((s) => (
                <li key={s.id}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3">
                    <input type="checkbox" className="size-5 shrink-0" checked={hb.done.has(s.id)} onChange={() => hb.toggleStep(s.id)} />
                    <span className={`min-w-0 flex-1 ${hb.done.has(s.id) ? "text-stone-400 line-through" : ""}`}>{s.text}</span>
                    {s.minutes && <span className="tnum text-xs text-stone-400">{s.minutes} min</span>}
                  </label>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {todays.length > 0 && (
        <section className="card p-4" aria-label="Habits">
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <Link href="/habits" className="font-semibold underline-offset-2 hover:underline">
              Habits
            </Link>
            <span className="tnum text-sm text-stone-500">
              {doneCount} of {todays.length}
            </span>
          </div>
          <ul className="flex flex-wrap gap-2">
            {todays.map((h) => {
              const n = countOn(hb.checks, h.id, hb.today);
              const ok = n >= h.target;
              const st = streak(h, hb.checks, hb.today);
              const label = `${h.name}${h.target > 1 ? `, ${n} of ${h.target}` : ok ? ", done" : ""}${st > 1 ? `, ${st}-day streak` : ""}`;
              return (
                <li key={h.id} className="flex">
                  <button
                    aria-label={label}
                    aria-pressed={ok}
                    onClick={() => hb.setCount(h.id, hb.today, h.target > 1 ? Math.min(n + 1, 50) : ok ? 0 : 1)}
                    className={`flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-sm ${
                      ok
                        ? "border-green-700 bg-green-700 text-white dark:border-green-600 dark:bg-green-700"
                        : "border-stone-300 hover:bg-stone-50 dark:border-stone-700 dark:hover:bg-stone-900"
                    } ${h.target > 1 ? "rounded-r-none border-r-0" : ""}`}
                  >
                    <span aria-hidden>{h.emoji || (ok ? "✓" : "○")}</span>
                    {h.name}
                    {h.target > 1 && (
                      <span className={`tnum text-xs ${ok ? "text-green-100" : "text-stone-500"}`}>
                        {n}/{h.target}
                      </span>
                    )}
                    {st > 1 && <span className={`tnum text-xs ${ok ? "text-green-100" : "text-stone-500"}`}>🔥{st}</span>}
                  </button>
                  {h.target > 1 && (
                    <button
                      aria-label={`One less ${h.name}`}
                      disabled={n === 0}
                      onClick={() => hb.setCount(h.id, hb.today, n - 1)}
                      className={`min-h-11 rounded-r-full border px-2.5 text-sm disabled:opacity-40 ${ok ? "border-green-700 bg-green-800 text-white" : "border-stone-300 dark:border-stone-700"}`}
                    >
                      −
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}
