"use client";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { AREA_META } from "@/lib/areas";
import { FOCUS_EVENT, hm, hoursByArea, type Session } from "@/lib/focus";
import { supabaseBrowser } from "@/lib/supabase/client";
import { addDays, ctToISO } from "@/lib/time";

/** Focus time in a week (Monday `weekStart`), by area. Hidden when nothing was logged. */
export function FocusHours({ weekStart, title = "Focus time" }: { weekStart: string; title?: string }) {
  const { userId } = useData();
  const [rows, setRows] = useState<Session[] | null>(null);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    const load = () =>
      supabaseBrowser()
        .from("focus_sessions")
        .select("area, minutes, started_at, task_id")
        .gte("started_at", ctToISO(weekStart, 0))
        .lt("started_at", ctToISO(addDays(weekStart, 7), 0))
        .limit(2000)
        .then(({ data }) => live && setRows((data ?? []) as Session[]));
    void load();
    // A session that just ended shows up here too.
    const again = () => setTimeout(load, 800);
    window.addEventListener(FOCUS_EVENT, again);
    return () => {
      live = false;
      window.removeEventListener(FOCUS_EVENT, again);
    };
  }, [userId, weekStart]);
  if (!rows?.length) return null;
  const by = hoursByArea(rows);
  const total = by.reduce((s, x) => s + x.minutes, 0);
  const max = Math.max(...by.map((x) => x.minutes));
  return (
    <section className="card p-4" aria-label={title}>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">{title}</h2>
        <span className="tnum text-sm text-stone-500">
          {hm(total)} · {rows.length} session{rows.length === 1 ? "" : "s"}
        </span>
      </div>
      <ul className="space-y-1.5">
        {by.map((x) => (
          <li key={x.area} className="grid grid-cols-[6.5rem_1fr_3.5rem] items-center gap-2 text-sm">
            <span className="truncate">{AREA_META[x.area].label}</span>
            <span className="h-3 overflow-hidden rounded-full bg-stone-100 dark:bg-stone-800" aria-hidden>
              <span className={`block h-full rounded-full ${AREA_META[x.area].bar}`} style={{ width: `${Math.max(4, (x.minutes / max) * 100)}%` }} />
            </span>
            <span className="tnum text-right text-stone-600 dark:text-stone-300">{hm(x.minutes)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
