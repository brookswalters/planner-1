"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useData } from "@/components/DataProvider";
import { loadBadge } from "@/components/calendar/WeekView";
import { AREA_META } from "@/lib/areas";
import { buildDays, dayLoad, hoursLabel, type CalItem, type Sources } from "@/lib/calendar";
import { planWeekStart, routinesOn } from "@/lib/plan-week";
import { cleanPriorities } from "@/lib/review";
import { supabaseBrowser } from "@/lib/supabase/client";
import { addDays, ctToISO, formatClock } from "@/lib/time";
import type { Task } from "@/lib/types";

type Routine = { id: string; name: string; weekdays: number[]; active: boolean; start_time: string | null };
type Meal = { day: string; slot: string; custom: string | null; recipes: { title: string } | null };
type Trip = { id: string; destination: string; start_on: string | null; end_on: string | null };

const dayName = (d: string, style: "long" | "short" = "long") =>
  new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", weekday: style, month: "short", day: "numeric" });
const SHOW = new Set(["task", "event"] as const);

/** Sunday planning: the week ahead at a glance, its 3 priorities, and a day for each loose task. */
export function PlanWeekView() {
  const [supabase] = useState(supabaseBrowser);
  const { userId, today, someday, slipping, refresh } = useData();
  const [start, setStart] = useState(() => planWeekStart(today));
  const week = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(start, i)), [start]);
  const [items, setItems] = useState<Map<string, CalItem[]>>(new Map());
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [prio, setPrio] = useState(["", "", ""]);
  const [saved, setSaved] = useState<string | null>(null);
  // Typing before the week finishes loading shouldn't get wiped by it.
  const typed = useRef<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const thisWeek = addDays(today, -((new Date(today + "T12:00:00Z").getUTCDay() + 6) % 7));

  const load = useCallback(async () => {
    if (!userId) return;
    const end = week[6];
    const [t, e, r, m, tr, wp] = await Promise.all([
      supabase.from("tasks").select("id, title, area, status, plan_date, start_at, due_at, duration_min").gte("plan_date", start).lte("plan_date", end).neq("status", "dropped").limit(1000),
      supabase.from("events_cache").select("id, title, start_at, end_at, all_day, calendar").gte("start_at", ctToISO(start, 0)).lt("start_at", ctToISO(addDays(end, 1), 0)).limit(1000),
      supabase.from("gym_routines").select("id, name, weekdays, active, start_time").eq("active", true),
      supabase.from("meal_plan").select("day, slot, custom, recipes(title)").gte("day", start).lte("day", end),
      supabase.from("trips").select("id, destination, start_on, end_on").lte("start_on", end).gte("end_on", start),
      supabase.from("week_plans").select("priorities").eq("week_start", start).maybeSingle(),
    ]);
    const src: Sources = { tasks: (t.data ?? []) as Sources["tasks"], events: ((e.data ?? []) as Sources["events"]).filter((x) => !x.id.startsWith("trip|")), trips: [], dates: [], money: [] };
    setItems(buildDays(src, start, end, new Set(SHOW)));
    setRoutines((r.data ?? []) as Routine[]);
    setMeals((m.data ?? []) as unknown as Meal[]);
    setTrips((tr.data ?? []) as Trip[]);
    const p = cleanPriorities(wp.data?.priorities).map((x) => x.text);
    if (typed.current !== start) setPrio([p[0] ?? "", p[1] ?? "", p[2] ?? ""]);
  }, [supabase, userId, start, week]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const savePriorities = async () => {
    if (!userId) return;
    const { data: prev } = await supabase.from("week_plans").select("priorities").eq("week_start", start).maybeSingle();
    const old = cleanPriorities(prev?.priorities);
    const priorities = cleanPriorities(prio).map((p) => ({ ...p, done: old.find((o) => o.text === p.text)?.done ?? false }));
    const { error } = await supabase.from("week_plans").upsert({ user_id: userId, week_start: start, priorities }, { onConflict: "user_id,week_start" });
    setSaved(error ? error.message : "Saved. They show on Today all week.");
    await refresh();
  };

  // Loose tasks: no day yet, or rolled over a few times.
  const loose = useMemo(() => {
    const seen = new Set<string>();
    return [...slipping, ...someday].filter((t) => t.status !== "done" && !seen.has(t.id) && seen.add(t.id));
  }, [someday, slipping]);
  const place = async (t: Task, day: string) => {
    const { error } = await supabase.from("tasks").update({ plan_date: day, start_at: null, status: "todo" }).eq("id", t.id);
    if (error) return setMsg(error.message);
    setMsg(`${t.title} → ${dayName(day, "short")}`);
    await refresh();
    load();
  };

  const loads = week.map((d) => dayLoad(items.get(d) ?? []));
  const label = (d: string, i: number) => {
    const b = loadBadge(loads[i]);
    return `${dayName(d, "short")}${b ? ` · ${b.text.toLowerCase()}` : loads[i] ? ` · ${hoursLabel(loads[i])}` : ""}`;
  };

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <header className="flex flex-wrap items-center gap-2">
        <div className="mr-auto min-w-0">
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Plan the week</h1>
          <p className="text-stone-500">
            {dayName(week[0], "short")} – {dayName(week[6], "short")}
          </p>
        </div>
        <div className="flex rounded-xl border border-stone-300 p-0.5 dark:border-stone-700" role="group" aria-label="Which week">
          {[
            { d: thisWeek, l: "This week" },
            { d: addDays(thisWeek, 7), l: "Next week" },
          ].map((w) => (
            <button
              key={w.d}
              aria-pressed={start === w.d}
              onClick={() => setStart(w.d)}
              className={`min-h-10 rounded-lg px-3 text-sm ${start === w.d ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "text-stone-600 dark:text-stone-300"}`}
            >
              {w.l}
            </button>
          ))}
        </div>
      </header>

      <section className="card p-4" aria-label="The week's 3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">The week&rsquo;s 3</h2>
        <p className="mb-3 mt-1 text-sm text-stone-500">What would make this week a win? They show on Today all week.</p>
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            savePriorities();
          }}
        >
          {prio.map((p, i) => (
            <input
              key={i}
              className="input w-full"
              value={p}
              maxLength={140}
              aria-label={`Priority ${i + 1}`}
              placeholder={["Finish the deck", "Three gym days", "Call Grandma"][i]}
              onChange={(e) => {
                typed.current = start;
                setSaved(null);
                setPrio(prio.map((x, j) => (j === i ? e.target.value : x)));
              }}
            />
          ))}
          <div className="flex items-center gap-3">
            <button className="btn-primary">Save the 3</button>
            {saved && (
              <span className="text-sm text-stone-500" role="status">
                {saved}
              </span>
            )}
          </div>
        </form>
      </section>

      <section aria-label="Days" className="card divide-y divide-stone-100 p-0 dark:divide-stone-800">
        {week.map((d, i) => {
          const list = items.get(d) ?? [];
          const meetings = list.filter((x) => x.kind === "event" && x.min != null);
          const todo = list.filter((x) => x.kind === "task" && !x.done);
          const badge = loadBadge(loads[i]);
          const gym = routinesOn(routines, d);
          const dinner = meals.filter((m) => m.day === d).map((m) => m.recipes?.title ?? m.custom).filter(Boolean);
          const away = trips.filter((t) => t.start_on && t.start_on <= d && (t.end_on ?? t.start_on) >= d);
          return (
            <div key={d} className={`flex flex-wrap items-start gap-x-3 gap-y-1 px-4 py-3 ${d < today ? "opacity-50" : ""}`}>
              <div className="w-28 shrink-0">
                <div className={`font-medium ${d === today ? "text-green-800 dark:text-green-400" : ""}`}>{dayName(d, "short")}</div>
                {badge ? (
                  <span className={`rounded px-1 text-xs font-medium ${badge.cls}`}>
                    {badge.text} · {hoursLabel(loads[i])}
                  </span>
                ) : (
                  <span className="tnum text-xs text-stone-400">{loads[i] ? `${hoursLabel(loads[i])} planned` : "Open"}</span>
                )}
              </div>
              <ul className="flex min-w-0 flex-1 basis-56 flex-wrap gap-1 text-sm">
                {away.map((t) => (
                  <li key={t.id} className="rounded-md bg-sky-100 px-2 py-0.5 text-sky-900 dark:bg-sky-950 dark:text-sky-200">
                    ✈️ {t.destination}
                  </li>
                ))}
                {meetings.length > 0 && (
                  <li className="rounded-md bg-stone-200 px-2 py-0.5 text-stone-800 dark:bg-stone-700 dark:text-stone-100">
                    {meetings.length} meeting{meetings.length === 1 ? "" : "s"} from {formatClock(meetings[0].min!)}
                  </li>
                )}
                {todo.map((x) => (
                  <li key={x.key} className={`max-w-full truncate rounded-md px-2 py-0.5 ${AREA_META[x.area ?? "personal"].chip}`}>
                    {x.title}
                  </li>
                ))}
                {gym.map((r) => (
                  <li key={r.id} className="rounded-md bg-orange-100 px-2 py-0.5 text-orange-900 dark:bg-orange-950 dark:text-orange-200">
                    🏋️ {r.name}
                  </li>
                ))}
                {dinner.map((m, j) => (
                  <li key={j} className="max-w-full truncate rounded-md bg-lime-100 px-2 py-0.5 text-lime-900 dark:bg-lime-950 dark:text-lime-200">
                    🍽️ {m}
                  </li>
                ))}
                {!away.length && !meetings.length && !todo.length && !gym.length && !dinner.length && <li className="text-stone-400">Nothing yet</li>}
              </ul>
            </div>
          );
        })}
      </section>

      <section className="card p-4" aria-label="Give these a day">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">Give these a day</h2>
        <p className="mb-2 mt-1 text-sm text-stone-500">Someday tasks and ones that keep rolling over. Pick a day, or leave them be.</p>
        {msg && (
          <p className="mb-2 text-sm text-green-800 dark:text-green-400" role="status">
            {msg}
          </p>
        )}
        {loose.length === 0 ? (
          <p className="text-stone-500">Nothing loose. Nice.</p>
        ) : (
          <ul className="divide-y divide-stone-100 dark:divide-stone-800">
            {loose.map((t) => (
              <li key={t.id} className="flex min-h-12 flex-wrap items-center gap-2 py-1.5">
                <span className={`size-2.5 shrink-0 rounded-full ${AREA_META[t.area].dot}`} aria-hidden />
                <span className="min-w-0 flex-1 basis-40 truncate">{t.title}</span>
                {t.plan_date && <span className="text-xs text-stone-500">rolled over {t.rollover_count}×</span>}
                <select
                  className="input min-h-10 w-auto py-1 text-sm"
                  value=""
                  aria-label={`Day for ${t.title}`}
                  onChange={(e) => e.target.value && place(t, e.target.value)}
                >
                  <option value="">Pick a day…</option>
                  {week.map((d, i) => (
                    <option key={d} value={d} disabled={d < today}>
                      {label(d, i)}
                    </option>
                  ))}
                </select>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="text-sm text-stone-500">
        Want to move things around by the hour? <Link href="/calendar" className="font-medium text-green-800 underline-offset-2 hover:underline dark:text-green-400">Open the calendar</Link>.
      </p>
    </div>
  );
}
