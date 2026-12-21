"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { AREA_META } from "@/lib/areas";
import { hm } from "@/lib/focus";
import type { Habit, HabitCheck } from "@/lib/habits";
import { KIND_META, type Memory } from "@/lib/memories";
import { money } from "@/lib/money";
import type { RecapSrc } from "@/lib/recap";
import { supabaseBrowser } from "@/lib/supabase/client";
import { ctToISO } from "@/lib/time";
import type { Area } from "@/lib/types";
import { MONTHS, reviewYear, yearReview, type YearReview as YR, type YearSrc } from "@/lib/year-review";
import { Stat } from "./RecapView";

const privateKey = (uid: string) => `lifehub:year-private:${uid}`;
type Res<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

/** Every row, 1000 at a time (Supabase sends at most 1000 per request). Stops quietly on an error. */
async function all<T>(make: (from: number, to: number) => Res<T>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < 50; i++) {
    const { data, error } = await make(i * 1000, i * 1000 + 999).then(
      (x) => x,
      () => ({ data: null, error: true }),
    );
    if (error || !data) break;
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}

/** "3 games attended · 2–1 record" (the record only when results were logged). */
function gamesLine(g: { w: number; l: number; t: number; games: number }) {
  if (!g.games) return undefined;
  const rec = g.w + g.l + g.t ? ` · ${g.w}–${g.l}${g.t ? `–${g.t}` : ""} record` : "";
  return `${g.games} game${g.games === 1 ? "" : "s"} attended${rec}`;
}

function Bars({ label, values, unit }: { label: string; values: number[]; unit: string }) {
  const max = Math.max(...values, 1);
  return (
    <section className="card p-4" aria-label={label}>
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">{label}</h2>
      <div className="flex h-28 items-end gap-1" role="img" aria-label={values.map((v, i) => `${MONTHS[i]} ${v}`).join(", ")}>
        {values.map((v, i) => (
          <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${MONTHS[i]}: ${v} ${unit}`}>
            <span className="tnum text-[10px] text-stone-500">{v || ""}</span>
            <div className="w-full rounded-t bg-emerald-600/85" style={{ height: `${v ? Math.max(4, (v / max) * 80) : 1}%`, opacity: v ? 1 : 0.3 }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-1 text-center text-[10px] text-stone-500">
        {MONTHS.map((m) => (
          <span key={m} className="flex-1">
            {m[0]}
          </span>
        ))}
      </div>
    </section>
  );
}

/** A whole year in review, worked out on this device. Money and Health only when you ask for them. */
export function YearReview() {
  const { userId, today } = useData();
  const [year, setYear] = useState(() => reviewYear(today));
  const [priv, setPriv] = useState(false);
  const [got, setGot] = useState<{ key: string; r: YR } | null>(null);
  // Only show numbers for the year (and Money setting) on screen, never the last one's while the next loads.
  const r = got?.key === `${year}:${priv}` ? got.r : null;

  useEffect(() => {
    if (!userId) return;
    const t = setTimeout(() => setPriv(localStorage.getItem(privateKey(userId)) === "1"), 0);
    return () => clearTimeout(t);
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    let live = true;
    const sb = supabaseBrowser();
    const from = `${year}-01-01`;
    const to = `${year}-12-31`;
    const fromISO = ctToISO(from, 0);
    const toISO = ctToISO(`${year + 1}-01-01`, 0);
    const count = (p: PromiseLike<{ count: number | null }>) => Promise.resolve(p).then((x) => x.count ?? 0, () => 0);
    const t = setTimeout(async () => {
      const [tasksDone, plans, habits, checks, workouts, focus, memoryRows, trips, media, games, journalDays, wins, meals, recipesAdded, txns, checkins, health] = await Promise.all([
        all((a, b) => sb.from("tasks").select("area, completed_at").eq("status", "done").gte("completed_at", fromISO).lt("completed_at", toISO).order("completed_at").range(a, b)),
        all((a, b) => sb.from("day_plans").select("plan_date, top3, shutdown_done").gte("plan_date", from).lte("plan_date", to).order("plan_date").range(a, b)),
        all((a, b) => sb.from("habits").select("*").range(a, b)),
        all((a, b) => sb.from("habit_checks").select("habit_id, day, count").gte("day", from).lte("day", to).order("day").range(a, b)),
        all((a, b) => sb.from("gym_workouts").select("day, minutes").gte("day", from).lte("day", to).order("day").range(a, b)),
        all((a, b) => sb.from("focus_sessions").select("area, minutes").gte("started_at", fromISO).lt("started_at", toISO).order("started_at").range(a, b)),
        all((a, b) => sb.from("memories").select("*").gte("happened_on", from).lte("happened_on", to).order("happened_on").range(a, b)),
        all((a, b) => sb.from("trips").select("destination, start_on, end_on").lte("start_on", to).gte("end_on", from).range(a, b)),
        all((a, b) => sb.from("media").select("title, kind, watched_on, status").gte("watched_on", from).lte("watched_on", to).order("watched_on").range(a, b)),
        all((a, b) => sb.from("daily_results").select("played_on, solved").gte("played_on", from).lte("played_on", to).order("played_on").range(a, b)),
        count(sb.from("journal").select("day", { count: "exact", head: true }).gte("day", from).lte("day", to)),
        count(sb.from("work_wins").select("day", { count: "exact", head: true }).gte("day", from).lte("day", to)),
        all((a, b) => sb.from("meal_plan").select("day, recipes(title)").not("recipe_id", "is", null).gte("day", from).lte("day", to).order("day").range(a, b)),
        count(sb.from("recipes").select("id", { count: "exact", head: true }).gte("created_at", fromISO).lt("created_at", toISO)),
        priv ? all((a, b) => sb.from("transactions").select("amount, category, description").gte("posted_on", from).lte("posted_on", to).order("posted_on").range(a, b)) : Promise.resolve([]),
        priv ? all((a, b) => sb.from("checkins").select("mood, energy").gte("day", from).lte("day", to).order("day").range(a, b)) : Promise.resolve([]),
        priv ? all((a, b) => sb.from("health_daily").select("sleep_min, steps").gte("day", from).lte("day", to).order("day").range(a, b)) : Promise.resolve([]),
      ]);
      // How many Top 3 picks got done (looked up in chunks so the request stays short).
      const ids = [...new Set((plans as RecapSrc["plans"]).flatMap((p) => p.top3 ?? []))];
      let topDone = 0;
      for (let i = 0; i < ids.length; i += 150) {
        topDone += await count(sb.from("tasks").select("id", { count: "exact", head: true }).in("id", ids.slice(i, i + 150)).eq("status", "done"));
      }
      if (!live) return;
      const src: YearSrc = {
        tasksDone: tasksDone as RecapSrc["tasksDone"],
        plans: plans as RecapSrc["plans"],
        topDone,
        habits: habits as Habit[],
        checks: checks as HabitCheck[],
        workouts: workouts as RecapSrc["workouts"],
        focus: focus as RecapSrc["focus"],
        memories: memoryRows as RecapSrc["memories"],
        memoryRows: memoryRows as Memory[],
        trips: trips as RecapSrc["trips"],
        media: media as RecapSrc["media"],
        games: games as RecapSrc["games"],
        journalDays,
        wins,
        txns: (txns as { amount: number; category: string | null; description: string }[]).map((x) => ({ ...x, amount: Number(x.amount) })),
        checkins: checkins as RecapSrc["checkins"],
        sleep: health as RecapSrc["sleep"],
        steps: health as YearSrc["steps"],
        meals: (meals as unknown as { day: string; recipes: { title: string } | null }[]).map((m) => ({ day: m.day, recipe: m.recipes?.title ?? null })),
        recipesAdded,
      };
      setGot({ key: `${year}:${priv}`, r: yearReview(src, year, today) });
    }, 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [userId, year, today, priv]);

  const current = year === +today.slice(0, 4);
  const togglePriv = (on: boolean) => {
    if (userId) localStorage.setItem(privateKey(userId), on ? "1" : "0");
    setPriv(on);
  };

  return (
    <div className="space-y-4">
      <header className="flex items-center gap-1">
        <div className="mr-auto min-w-0">
          <h1 className="truncate text-2xl font-bold tracking-tight md:text-3xl">{year}</h1>
          <p className="text-sm text-stone-500">{current ? `Your year so far, through ${new Date(today + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", month: "long", day: "numeric" })}` : "Your year in review"}</p>
        </div>
        <button className="btn-ghost w-11 px-0 text-xl" onClick={() => setYear(year - 1)} aria-label="Previous year">
          ‹
        </button>
        <button className="btn-ghost w-11 px-0 text-xl" onClick={() => setYear(year + 1)} disabled={current} aria-label="Next year">
          ›
        </button>
      </header>

      {!r ? (
        <p className="text-stone-500">Adding up the year…</p>
      ) : r.empty && !priv ? (
        <p className="card p-4 text-stone-500">Nothing logged in {year} yet.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Tasks done" value={r.tasks.done.toLocaleString()} sub={r.bestTaskMonth != null ? `Best month: ${MONTHS[r.bestTaskMonth]}` : undefined} />
            <Stat label="Top 3 finished" value={r.top3.picked ? `${Math.round((r.top3.done / r.top3.picked) * 100)}%` : "–"} sub={`${r.top3.planned} days planned`} />
            <Stat label="Gym" value={`${r.gym.days} day${r.gym.days === 1 ? "" : "s"}`} sub={r.bestGymMonth != null ? `Best month: ${MONTHS[r.bestGymMonth]}${r.gym.minutes ? ` · ${hm(r.gym.minutes)}` : ""}` : undefined} href="/gym" />
            <Stat label="Focus" value={r.focusMin ? hm(r.focusMin) : "–"} sub="from focus timers" />
            {r.memoryYear.total > 0 && <Stat label="Memories" value={String(r.memoryYear.total)} sub={gamesLine(r.memoryYear.games)} href="/memories" />}
            {r.memoryYear.rounds > 0 && <Stat label="Golf" value={`${r.memoryYear.rounds} round${r.memoryYear.rounds === 1 ? "" : "s"}`} sub={r.memoryYear.bestGolf != null ? `Best: ${r.memoryYear.bestGolf}` : undefined} href="/memories" />}
            {r.trips.length > 0 && <Stat label="Trips" value={String(r.trips.length)} sub={`${r.tripDays} days away`} href="/trips" />}
            {(r.movies > 0 || r.books > 0) && <Stat label="Watched · read" value={`${r.movies} · ${r.books}`} sub="movies & shows · books" href="/media" />}
            {r.meals.fromRecipes > 0 && <Stat label="Meals from recipes" value={String(r.meals.fromRecipes)} sub={r.meals.recipesAdded ? `${r.meals.recipesAdded} new recipes` : undefined} href="/meals" />}
            {r.games.played > 0 && <Stat label="Daily games" value={String(r.games.played)} sub={`${r.games.solved} solved`} href="/play" />}
            {r.journalDays > 0 && <Stat label="Journal" value={`${r.journalDays} days`} href="/journal" />}
            {r.wins > 0 && <Stat label="Work wins" value={String(r.wins)} href="/work" />}
          </div>

          {r.tasks.done > 0 && <Bars label="Tasks done by month" values={r.tasksByMonth} unit="tasks" />}
          {r.gym.days > 0 && <Bars label="Gym days by month" values={r.gymByMonth} unit="days" />}

          {r.tasks.byArea.length > 1 && (
            <section className="card p-4" aria-label="Tasks by area">
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">Tasks by area</h2>
              <ul className="space-y-1.5">
                {r.tasks.byArea.map(([a, n]) => (
                  <li key={a} className="grid grid-cols-[6.5rem_1fr_3rem] items-center gap-2 text-sm">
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
              {r.topHabit && r.topHabit.best > 1 && (
                <p className="mb-2 text-sm">
                  Longest run: <b>{r.topHabit.best} in a row</b> of {r.topHabit.emoji ? `${r.topHabit.emoji} ` : ""}
                  {r.topHabit.name}.
                </p>
              )}
              <ul className="divide-y divide-stone-100 dark:divide-stone-800">
                {r.habits.map((h) => (
                  <li key={h.name} className="flex items-center gap-3 py-2">
                    <span className="min-w-0 flex-1 truncate">
                      {h.emoji ? `${h.emoji} ` : ""}
                      {h.name}
                    </span>
                    <span className="tnum text-sm text-stone-500">{h.due ? Math.round((h.hit / h.due) * 100) : 0}% of days</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {r.memoryYear.total > 0 && (
            <section className="card p-4" aria-label="Memories">
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">Memories</h2>
              <p className="text-sm">
                {r.memoryYear.byKind.map((k) => `${KIND_META[k.kind].emoji} ${k.n} ${KIND_META[k.kind].label.toLowerCase()}`).join(" · ")}
              </p>
              {r.memoryYear.places.length > 0 && <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">Top places: {r.memoryYear.places.map((p) => p.name).join(", ")}</p>}
              {r.memoryYear.people.length > 0 && <p className="text-sm text-stone-600 dark:text-stone-400">Most often with: {r.memoryYear.people.map((p) => p.name).join(", ")}</p>}
              <Link href="/memories" className="mt-2 inline-block text-sm font-medium text-emerald-700 dark:text-emerald-400">
                See them all →
              </Link>
            </section>
          )}

          {r.meals.favorites.length > 0 && (
            <section className="card p-4" aria-label="Most-made dinners">
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">Most-made recipes</h2>
              <ol className="space-y-1">
                {r.meals.favorites.map(([title, n]) => (
                  <li key={title} className="flex justify-between gap-2">
                    <span className="truncate">{title}</span>
                    <span className="tnum text-sm text-stone-500">{n}×</span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {priv && (
            <>
              {(r.money.in > 0 || r.money.out > 0) && (
                <section className="card p-4" aria-label="Money for the year">
                  <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">Money</h2>
                  <p className="tnum">
                    {money(r.money.in, { cents: false })} in · {money(r.money.out, { cents: false })} out · <b>{money(r.money.in - r.money.out, { cents: false })}</b> kept
                  </p>
                  {r.money.top.length > 0 && <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">Most went to: {r.money.top.map(([c, v]) => `${c} (${money(v, { cents: false })})`).join(", ")}</p>}
                </section>
              )}
              {(r.mood != null || r.sleepHours != null || r.stepsAvg != null) && (
                <section className="card p-4" aria-label="Health for the year">
                  <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">Health</h2>
                  <ul className="space-y-1 text-sm">
                    {r.mood != null && (
                      <li>
                        Mood {r.mood} · energy {r.energy ?? "–"} out of 5 ({r.checkins} check-ins)
                      </li>
                    )}
                    {r.sleepHours != null && <li>Sleep: {r.sleepHours}h a night on average</li>}
                    {r.stepsAvg != null && <li>Steps: {r.stepsAvg.toLocaleString()} a day on average</li>}
                  </ul>
                </section>
              )}
            </>
          )}
        </>
      )}

      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={priv} onChange={(e) => togglePriv(e.target.checked)} />
        <span>Include Money and Health (off by default, so you can show the rest to someone)</span>
      </label>
      <p className="text-xs text-stone-500">Worked out on this device from your own data. Nothing here is sent to Claude or anyone else.</p>
    </div>
  );
}
