"use client";
import Link from "next/link";
import { useData } from "@/components/DataProvider";
import { AREA_META } from "@/lib/areas";
import { goalStats } from "@/lib/goals";
import { addDays, ctDateOf, weekDates } from "@/lib/time";
import type { Task } from "@/lib/types";

export function GoalsTile() {
  const { goals, checkins, today, ready } = useData();
  return (
    <Link href="/goals" className="card block p-4 transition hover:border-stone-300 dark:hover:border-stone-700">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-stone-500">Goals</h2>
      {ready && goals.length === 0 && <p className="text-stone-500">Set up your goals →</p>}
      <div className="grid grid-cols-2 gap-3">
        {goals.map((g) => {
          const s = goalStats(g, checkins, today);
          return (
            <div key={g.id}>
              <div className="tnum text-4xl font-bold leading-none">{s.dayCount}</div>
              <div className="mt-1 text-sm text-stone-600 dark:text-stone-400">
                {s.dayCount === 1 ? "day" : "days"} · {g.name}
              </div>
              {!s.todayCheckin && <div className="mt-1 text-xs font-medium text-amber-600">Check in today</div>}
            </div>
          );
        })}
      </div>
    </Link>
  );
}

/** Consecutive planned days ending today (or yesterday, if today isn't planned yet). */
export function planStreak(plannedDays: { plan_date: string; top3: string[] | null; shutdown_done: boolean | null }[], today: string) {
  const planned = new Set(plannedDays.filter((d) => (d.top3?.length ?? 0) > 0 || d.shutdown_done).map((d) => d.plan_date));
  let day = planned.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (planned.has(day)) {
    n++;
    day = addDays(day, -1);
  }
  return n;
}

export function WeekTile() {
  const { weekDone, plannedDays, today } = useData();
  const days = weekDates(today);
  const counts = days.map((d) => {
    const done = weekDone.filter((t) => t.completed_at && ctDateOf(t.completed_at) === d);
    const work = done.filter((t) => t.area === "work").length;
    return { d, work, other: done.length - work };
  });
  const max = Math.max(4, ...counts.map((c) => c.work + c.other));
  const streak = planStreak(plannedDays, today);
  const totalWork = counts.reduce((a, c) => a + c.work, 0);
  const totalOther = counts.reduce((a, c) => a + c.other, 0);

  return (
    <div className="card p-4">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">This week</h2>
        <span className="tnum text-sm text-stone-500">
          {streak} day{streak === 1 ? "" : "s"} planned in a row
        </span>
      </div>
      <div className="flex h-28 items-end gap-2" role="img" aria-label="Tasks done per day this week">
        {counts.map((c, i) => {
          const total = c.work + c.other;
          return (
            <div key={c.d} className="flex flex-1 flex-col items-center gap-1">
              <span className="tnum text-xs text-stone-500">{total || ""}</span>
              <div className="flex w-full flex-col justify-end overflow-hidden rounded-md bg-stone-100 dark:bg-stone-800" style={{ height: 80 }}>
                <div className={AREA_META.personal.bar} style={{ height: `${(c.other / max) * 100}%` }} />
                <div className={AREA_META.work.bar} style={{ height: `${(c.work / max) * 100}%` }} />
              </div>
              <span className={`text-xs ${c.d === today ? "font-bold" : "text-stone-500"}`}>{"MTWTFSS"[i]}</span>
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex gap-4 text-sm text-stone-600 dark:text-stone-400">
        <span className="flex items-center gap-1.5">
          <span className={`h-2.5 w-2.5 rounded-sm ${AREA_META.work.bar}`} /> Work <span className="tnum font-semibold">{totalWork}</span>
        </span>
        <span className="flex items-center gap-1.5">
          <span className={`h-2.5 w-2.5 rounded-sm ${AREA_META.personal.bar}`} /> Personal & rest{" "}
          <span className="tnum font-semibold">{totalOther}</span>
        </span>
      </div>
    </div>
  );
}

export function SlippingTile({ onOpen }: { onOpen: (t: Task) => void }) {
  const { slipping, moveToSomeday } = useData();
  return (
    <div className="card p-4">
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">Keeps slipping</h2>
      {slipping.length === 0 ? (
        <p className="text-stone-500">Nothing is sliding. 👌</p>
      ) : (
        <ul className="space-y-1">
          {slipping.map((t) => (
            <li key={t.id} className="flex min-h-11 items-center gap-2">
              <button className="min-w-0 flex-1 truncate text-left" onClick={() => onOpen(t)}>
                {t.title}
              </button>
              <span className="tnum text-sm text-amber-600">{t.rollover_count}×</span>
              <button className="rounded-full border border-stone-300 px-3 py-1.5 text-xs dark:border-stone-700" onClick={() => moveToSomeday(t.id)}>
                Someday
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
