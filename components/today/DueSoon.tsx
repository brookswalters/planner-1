"use client";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { DUE_TONE, dueLabel } from "@/lib/due";
import { supabaseBrowser } from "@/lib/supabase/client";
import { addDays, ctToISO, prettyDate } from "@/lib/time";
import type { Task } from "@/lib/types";

type Row = Pick<Task, "id" | "title" | "plan_date" | "due_at">;

/** Deadlines in the next week (or missed) for tasks that aren't on today's list, so nothing sneaks up. */
export function DueSoon() {
  const { userId, today, tasksVersion, updateTask, refresh } = useData();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    supabaseBrowser()
      .from("tasks")
      .select("id, title, plan_date, due_at")
      .in("status", ["todo", "doing"])
      .not("due_at", "is", null)
      .lt("due_at", ctToISO(addDays(today, 8), 0))
      .or(`plan_date.is.null,plan_date.neq.${today}`)
      .order("due_at")
      .limit(20)
      .then(({ data }) => {
        if (live) setRows((data ?? []) as Row[]);
      });
    return () => {
      live = false;
    };
  }, [userId, today, tasksVersion, tick]);
  if (!rows?.length) return null;
  return (
    <section className="card p-4" aria-label="Due soon">
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">⏰ Due soon</h2>
      <ul className="divide-y divide-stone-100 dark:divide-stone-800">
        {rows.map((r) => {
          const due = dueLabel(r.due_at!, today);
          return (
            <li key={r.id} className="flex min-h-12 items-center gap-2 py-1.5">
              <div className="min-w-0 flex-1">
                <div className="truncate">{r.title}</div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-stone-500">
                  <span className={`tnum rounded-full px-2 py-0.5 font-medium ${DUE_TONE[due.tone]}`}>{due.text}</span>
                  <span>{r.plan_date ? `Planned ${prettyDate(r.plan_date, today)}` : "In Someday"}</span>
                </div>
              </div>
              <button
                className="btn-outline min-h-10 shrink-0 px-3 text-sm"
                aria-label={`Do ${r.title} today`}
                onClick={async () => {
                  await updateTask(r.id, { plan_date: today, start_at: null });
                  await refresh();
                  setTick((n) => n + 1);
                }}
              >
                Do today
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
