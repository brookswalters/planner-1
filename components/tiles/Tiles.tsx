"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { grossSpent, type Txn } from "@/lib/money";
import { useData } from "@/components/DataProvider";
import { AREA_META } from "@/lib/areas";
import { goalStats } from "@/lib/goals";
import { ctDateOf, weekDates } from "@/lib/time";
import type { Goal, Task } from "@/lib/types";

// This month's actual spending in each goal's watched Money category (only for goals that set one).
function useGoalSpend(goals: Goal[], today: string) {
  const cats = [...new Set(goals.map((g) => g.money_category).filter((c): c is string => !!c))].sort().join("|");
  const [spend, setSpend] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!cats) return;
    const ym = today.slice(0, 7);
    let live = true;
    supabaseBrowser()
      .from("transactions")
      .select("category, amount, posted_on")
      .in("category", cats.split("|"))
      .gte("posted_on", `${ym}-01`)
      .lte("posted_on", `${ym}-31`)
      .then(({ data }) => {
        if (!live || !data) return;
        const txns = data.map((t) => ({ ...t, amount: Number(t.amount) })) as unknown as Txn[];
        setSpend(Object.fromEntries(cats.split("|").map((c) => [c, grossSpent(txns, c, ym)])));
      });
    return () => {
      live = false;
    };
  }, [cats, today]);
  return spend;
}

export function GoalsTile() {
  const { goals, checkins, today, ready } = useData();
  const spend = useGoalSpend(goals, today);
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
              {s.savedSoFar !== null && <div className="tnum mt-1 text-xs text-stone-500">${s.savedSoFar.toLocaleString()} not spent</div>}
              {g.money_category && spend[g.money_category] !== undefined && (
                <div className="tnum text-xs text-stone-500">
                  ${Math.round(spend[g.money_category]).toLocaleString()} spent this month
                </div>
              )}
              {!s.todayCheckin && <div className="mt-1 text-xs font-medium text-amber-600">Check in today</div>}
            </div>
          );
        })}
      </div>
    </Link>
  );
}

import { planStreak } from "@/lib/review";

export { planStreak };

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
              <button className="min-h-11 min-w-0 flex-1 truncate text-left" onClick={() => onOpen(t)}>
                {t.title}
              </button>
              <span className="tnum text-sm text-amber-600">{t.rollover_count}×</span>
              <button className="min-h-11 rounded-full border border-stone-300 px-3 text-xs dark:border-stone-700" onClick={() => moveToSomeday(t.id)}>
                Someday
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
