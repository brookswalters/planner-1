"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { buildDays, dayLoad, hoursLabel, loadLevel, type CalItem, type Sources } from "@/lib/calendar";
import { supabaseBrowser } from "@/lib/supabase/client";
import { addDays, ctToISO, formatClock } from "@/lib/time";

const SHOW = new Set(["task", "event"] as const);

/** Today: a heads-up when tomorrow is busy or packed, so you can move something tonight. */
export function TomorrowTile() {
  const { userId, today, tasksVersion } = useData();
  const [items, setItems] = useState<CalItem[] | null>(null);
  const day = addDays(today, 1);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    const sb = supabaseBrowser();
    Promise.all([
      sb.from("tasks").select("id, title, area, status, plan_date, start_at, due_at, duration_min").eq("plan_date", day).neq("status", "dropped").limit(300),
      sb.from("events_cache").select("id, title, start_at, end_at, all_day, calendar").gte("start_at", ctToISO(day, 0)).lt("start_at", ctToISO(addDays(day, 1), 0)).limit(300),
    ]).then(([t, e]) => {
      if (!live) return;
      const src: Sources = { tasks: (t.data ?? []) as Sources["tasks"], events: (e.data ?? []) as Sources["events"], trips: [], dates: [], money: [] };
      setItems(buildDays(src, day, day, new Set(SHOW)).get(day) ?? []);
    });
    return () => {
      live = false;
    };
  }, [userId, day, tasksVersion]);
  if (!items) return null;
  const load = dayLoad(items);
  const level = loadLevel(load);
  if (level === "light") return null;
  const meetings = items.filter((i) => i.kind === "event" && i.min != null).length;
  const todo = items.filter((i) => i.kind === "task" && !i.done).length;
  const first = items.find((i) => i.min != null && !i.done);
  return (
    <section
      className={`card space-y-1 border-l-4 p-4 ${level === "packed" ? "border-l-red-500" : "border-l-amber-500"}`}
      aria-label="Tomorrow"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">Tomorrow is {level}</h2>
        <span className="tnum shrink-0 text-sm text-stone-500">about {hoursLabel(load)}</span>
      </div>
      <p className="text-sm text-stone-600 dark:text-stone-400">
        {[meetings ? `${meetings} meeting${meetings === 1 ? "" : "s"}` : "", todo ? `${todo} task${todo === 1 ? "" : "s"}` : ""].filter(Boolean).join(" and ")}
        {first ? `, starting ${formatClock(first.min!)}` : ""}.{level === "packed" ? " Move something now so tomorrow fits." : ""}
      </p>
      <Link href="/calendar" className="inline-block text-sm font-medium text-green-800 underline-offset-2 hover:underline dark:text-green-400">
        See the week →
      </Link>
    </section>
  );
}
