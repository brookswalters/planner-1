"use client";
import Link from "next/link";
import { goalStreak, recoveryIn, weekCounts, weekdayOf } from "@/lib/gym";
import { formatClock } from "@/lib/time";
import { useGym } from "./useGym";

/** Today: this week's count against the goal, and today's routine. Hidden until Gym is used. */
export function GymTile() {
  const g = useGym({ full: false });
  if (!g.loaded || !g.ready || (g.routines.length === 0 && g.workouts.length === 0)) return null;
  const { thisWeek, history } = weekCounts(g.workouts, g.today);
  const streak = goalStreak(history, g.goal);
  const wd = weekdayOf(g.today);
  const todays = g.routines.filter((r) => r.active && r.weekdays.includes(wd));
  const done = new Set(g.workouts.filter((w) => w.day === g.today).map((w) => w.routine_id));
  const rec = recoveryIn(g.workouts, history[history.length - 1].start, g.today);
  const pct = Math.min(100, Math.round((thisWeek / g.goal) * 100));
  return (
    <section className="card space-y-2 p-4" aria-label="Gym this week">
      <div className="flex items-baseline justify-between gap-2">
        <Link href="/gym" className="font-semibold underline-offset-2 hover:underline">
          🏋️ Gym
        </Link>
        <span className="tnum text-sm text-stone-500">
          {thisWeek} of {g.goal} this week{thisWeek >= g.goal ? " ✅" : ""}
          {streak > 1 ? ` · ${streak}-wk streak` : ""}
          {rec.sessions ? ` · 🧖 ${rec.sessions}` : ""}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800" role="progressbar" aria-label="Weekly gym goal" aria-valuemin={0} aria-valuemax={g.goal} aria-valuenow={Math.min(thisWeek, g.goal)}>
        <div className="h-full rounded-full bg-orange-500" style={{ width: `${pct}%` }} />
      </div>
      {todays.length > 0 && (
        <ul className="space-y-1 text-sm">
          {todays.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate">
                {done.has(r.id) ? "✓ " : ""}
                {r.name}
                {r.start_time ? <span className="text-stone-500"> · {formatClock(+r.start_time.slice(0, 2) * 60 + +r.start_time.slice(3, 5))}</span> : null}
              </span>
              {!done.has(r.id) && (
                <Link href="/gym" className="shrink-0 text-orange-600 underline-offset-2 hover:underline dark:text-orange-400">
                  Log it →
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
