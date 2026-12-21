"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { AREA_META } from "@/lib/areas";
import { addMonthsYM, monthTitle, ym } from "@/lib/calendar";
import { hm } from "@/lib/focus";
import type { Habit, HabitCheck } from "@/lib/habits";
import { money } from "@/lib/money";
import { monthRange, recap, type Recap, type RecapSrc } from "@/lib/recap";
import { supabaseBrowser } from "@/lib/supabase/client";
import { ctToISO, addDays } from "@/lib/time";
import { YearReview } from "./YearReview";
import type { Area } from "@/lib/types";

const KIND_EMOJI: Record<string, string> = { game: "🏟️", concert: "🎤", golf: "⛳", trip: "✈️", milestone: "⭐" };

export function Stat({ label, value, sub, href }: { label: string; value: string; sub?: string; href?: string }) {
  const body = (
    <>
      <div className="text-sm text-stone-500">{label}</div>
      <div className="tnum text-2xl font-semibold">{value}</div>
      {sub && <div className="text-sm text-stone-500">{sub}</div>}
    </>
  );
  return href ? (
    <Link href={href} className="card block p-4 hover:bg-stone-50 dark:hover:bg-stone-900">
      {body}
    </Link>
  ) : (
    <div className="card p-4">{body}</div>
  );
}

/** Month or year in review (?view=year opens the year). */
export function RecapView({ initial = "month" }: { initial?: "month" | "year" }) {
  const [view, setView] = useState<"month" | "year">(initial);
  const pick = (v: "month" | "year") => {
    setView(v);
    const u = new URL(window.location.href);
    if (v === "year") u.searchParams.set("view", "year");
    else u.searchParams.delete("view");
    window.history.replaceState(null, "", u);
  };
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex gap-1" role="tablist" aria-label="Recap">
        {(["month", "year"] as const).map((v) => (
          <button
            key={v}
            role="tab"
            aria-selected={view === v}
            onClick={() => pick(v)}
            className={`min-h-10 rounded-full px-4 text-sm font-medium ${view === v ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "text-stone-500"}`}
          >
            {v === "month" ? "Month" : "Year"}
          </button>
        ))}
      </div>
      {view === "year" ? <YearReview /> : <MonthRecap />}
    </div>
  );
}

/** A month in review, worked out on the device from your own data. Never sent to Claude. */
function MonthRecap() {
  const { userId, today } = useData();
  // Early in a month, open on the one that just ended.
  const [month, setMonth] = useState(() => (Number(today.slice(8)) <= 5 ? addMonthsYM(ym(today), -1) : ym(today)));
  const [r, setR] = useState<Recap | null>(null);

  useEffect(() => {
    if (!userId) return;
    let live = true;
    const sb = supabaseBrowser();
    const { from, to } = monthRange(month);
    const fromISO = ctToISO(from, 0);
    const toISO = ctToISO(addDays(to, 1), 0);
    const safe = <T,>(p: PromiseLike<{ data: T[] | null }>) => Promise.resolve(p).then((x) => x.data ?? [], () => [] as T[]);
    Promise.all([
      safe(sb.from("tasks").select("area, completed_at").eq("status", "done").gte("completed_at", fromISO).lt("completed_at", toISO).limit(5000)),
      safe(sb.from("day_plans").select("plan_date, top3, shutdown_done").gte("plan_date", from).lte("plan_date", to)),
      safe(sb.from("habits").select("*")),
      safe(sb.from("habit_checks").select("habit_id, day, count").gte("day", from).lte("day", to)),
      safe(sb.from("gym_workouts").select("day, minutes").gte("day", from).lte("day", to)),
      safe(sb.from("focus_sessions").select("area, minutes").gte("started_at", fromISO).lt("started_at", toISO)),
      safe(sb.from("memories").select("title, happened_on, kind").gte("happened_on", from).lte("happened_on", to)),
      safe(sb.from("trips").select("destination, start_on, end_on").lte("start_on", to).gte("end_on", from)),
      safe(sb.from("media").select("title, kind, watched_on, status").gte("watched_on", from).lte("watched_on", to)),
      safe(sb.from("daily_results").select("played_on, solved").gte("played_on", from).lte("played_on", to)),
      safe(sb.from("journal").select("day").gte("day", from).lte("day", to)),
      safe(sb.from("work_wins").select("day").gte("day", from).lte("day", to)),
      safe(sb.from("transactions").select("amount, category, description").gte("posted_on", from).lte("posted_on", to).limit(5000)),
      safe(sb.from("checkins").select("mood, energy").gte("day", from).lte("day", to)),
      safe(sb.from("health_daily").select("sleep_min").gte("day", from).lte("day", to)),
    ]).then(async (res) => {
      const plans = res[1] as RecapSrc["plans"];
      const ids = [...new Set(plans.flatMap((p) => p.top3 ?? []))];
      const top = ids.length ? await safe(sb.from("tasks").select("id").in("id", ids).eq("status", "done")) : [];
      if (!live) return;
      const src: RecapSrc = {
        tasksDone: res[0] as RecapSrc["tasksDone"],
        plans,
        topDone: top.length,
        habits: res[2] as Habit[],
        checks: res[3] as HabitCheck[],
        workouts: res[4] as RecapSrc["workouts"],
        focus: res[5] as RecapSrc["focus"],
        memories: res[6] as RecapSrc["memories"],
        trips: res[7] as RecapSrc["trips"],
        media: res[8] as RecapSrc["media"],
        games: res[9] as RecapSrc["games"],
        journalDays: (res[10] as unknown[]).length,
        wins: (res[11] as unknown[]).length,
        txns: (res[12] as { amount: number; category: string | null; description: string }[]).map((t) => ({ ...t, amount: Number(t.amount) })),
        checkins: res[13] as RecapSrc["checkins"],
        sleep: res[14] as RecapSrc["sleep"],
      };
      setR(recap(src, month, today));
    });
    return () => {
      live = false;
    };
  }, [userId, month, today]);

  const current = month === ym(today);
  return (
    <div className="space-y-4">
      <header className="flex items-center gap-1">
        <div className="mr-auto min-w-0">
          <h1 className="truncate text-2xl font-bold tracking-tight md:text-3xl">{monthTitle(month)}</h1>
          <p className="text-sm text-stone-500">{current && r ? `So far: ${r.daysIn} days in` : "Your month in review"}</p>
        </div>
        <button className="btn-ghost w-11 px-0 text-xl" onClick={() => setMonth(addMonthsYM(month, -1))} aria-label="Previous month">
          ‹
        </button>
        <button className="btn-ghost w-11 px-0 text-xl" onClick={() => setMonth(addMonthsYM(month, 1))} disabled={current} aria-label="Next month">
          ›
        </button>
      </header>
      {!r ? (
        <p className="text-stone-500">Adding it up…</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Tasks done" value={String(r.tasks.done)} sub={r.tasks.byArea[0] ? `Most: ${AREA_META[r.tasks.byArea[0][0] as Area]?.label ?? r.tasks.byArea[0][0]}` : undefined} />
            <Stat label="Top 3 finished" value={r.top3.picked ? `${Math.round((r.top3.done / r.top3.picked) * 100)}%` : "–"} sub={`${r.top3.planned} days planned · ${r.top3.shutdowns} shutdowns`} />
            <Stat label="Gym" value={`${r.gym.days} day${r.gym.days === 1 ? "" : "s"}`} sub={r.gym.minutes ? hm(r.gym.minutes) : undefined} href="/gym" />
            <Stat label="Focus" value={r.focusMin ? hm(r.focusMin) : "–"} sub="from focus timers" />
            {(r.money.in > 0 || r.money.out > 0) && (
              <Stat label="Money in − out" value={money(r.money.in - r.money.out)} sub={`${money(r.money.in)} in · ${money(r.money.out)} out`} href="/money" />
            )}
            {r.mood != null && <Stat label="Mood · energy" value={`${r.mood} · ${r.energy ?? "–"}`} sub={`out of 5, ${r.checkins} check-ins`} href="/health#mood" />}
            {r.sleepHours != null && <Stat label="Sleep" value={`${r.sleepHours}h`} sub="average a night" href="/health" />}
            {r.games.played > 0 && <Stat label="Daily games" value={String(r.games.played)} sub={`${r.games.solved} solved · ${r.games.days} days`} href="/play" />}
            {r.journalDays > 0 && <Stat label="Journal" value={`${r.journalDays} days`} href="/journal" />}
            {r.wins > 0 && <Stat label="Work wins" value={String(r.wins)} href="/work" />}
          </div>

          {r.tasks.byArea.length > 1 && (
            <section className="card p-4" aria-label="Tasks by area">
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">Tasks by area</h2>
              <ul className="space-y-1.5">
                {r.tasks.byArea.map(([a, n]) => (
                  <li key={a} className="grid grid-cols-[6.5rem_1fr_2.5rem] items-center gap-2 text-sm">
                    <span className="truncate">{AREA_META[a as Area]?.label ?? a}</span>
                    <span className="h-3 overflow-hidden rounded-full bg-stone-100 dark:bg-stone-800" aria-hidden>
                      <span className={`block h-full rounded-full ${AREA_META[a as Area]?.bar ?? "bg-stone-500"}`} style={{ width: `${Math.max(4, (n / r.tasks.byArea[0][1]) * 100)}%` }} />
                    </span>
                    <span className="tnum text-right">{n}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {r.habits.length > 0 && (
            <section className="card p-4" aria-label="Habits">
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">Habits</h2>
              <ul className="divide-y divide-stone-100 dark:divide-stone-800">
                {r.habits.map((h) => (
                  <li key={h.name} className="flex items-center gap-3 py-2">
                    <span className="min-w-0 flex-1 truncate">
                      {h.emoji ? `${h.emoji} ` : ""}
                      {h.name}
                    </span>
                    <span className="tnum text-sm text-stone-500">
                      {h.hit} of {h.due} days · best run {h.best}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {(r.memories.length > 0 || r.trips.length > 0 || r.media.length > 0) && (
            <section className="card p-4" aria-label="Highlights">
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">Highlights</h2>
              <ul className="space-y-1">
                {r.trips.map((t, i) => (
                  <li key={"t" + i}>✈️ {t.destination}</li>
                ))}
                {r.memories.map((m, i) => (
                  <li key={"m" + i}>
                    {KIND_EMOJI[m.kind] ?? "⭐"} {m.title} <span className="text-sm text-stone-500">· {m.happened_on.slice(5)}</span>
                  </li>
                ))}
                {r.media.map((m, i) => (
                  <li key={"x" + i}>
                    {m.kind === "book" ? "📖" : "🎬"} {m.title}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {r.money.top.length > 0 && (
            <section className="card p-4" aria-label="Biggest spending">
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">Biggest spending</h2>
              <ul className="space-y-1">
                {r.money.top.map(([c, v]) => (
                  <li key={c} className="flex justify-between gap-2">
                    <span>{c}</span>
                    <span className="tnum">{money(v)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <p className="text-xs text-stone-500">Worked out on this device from your own data. Nothing here is sent to Claude or anyone else.</p>
        </>
      )}
    </div>
  );
}
