"use client";
import { useState } from "react";
import { useData } from "@/components/DataProvider";
import { AREA_META } from "@/lib/areas";
import { AREAS, type Task } from "@/lib/types";
import { TaskRow } from "./TaskRow";

/** Today's tasks with no time block, grouped by area. */
export function TaskList({ onOpen }: { onOpen: (t: Task) => void }) {
  const { tasks, ready } = useData();
  const [showDone, setShowDone] = useState(false);
  const unscheduled = tasks.filter((t) => !t.start_at);
  const open = unscheduled.filter((t) => t.status !== "done");
  const done = unscheduled.filter((t) => t.status === "done");

  return (
    <section className="card p-4" aria-label="Unscheduled">
      <div className="mb-2 flex items-baseline justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">Unscheduled</h2>
        <span className="tnum text-sm text-stone-500">{open.length} open</span>
      </div>

      {ready && open.length === 0 && (
        <p className="py-4 text-center text-stone-500">Nothing unscheduled. Dump what&apos;s on your mind above.</p>
      )}

      <div className="space-y-4">
        {AREAS.map((area) => {
          const list = open
            .filter((t) => t.area === area)
            .sort((a, b) => (a.priority ?? 2) - (b.priority ?? 2));
          if (!list.length) return null;
          return (
            <div key={area}>
              <div className="mb-1 flex items-center gap-2 px-1 text-sm font-medium text-stone-600 dark:text-stone-400">
                <span className={`h-2.5 w-2.5 rounded-full ${AREA_META[area].dot}`} />
                {AREA_META[area].label}
              </div>
              <ul className="divide-y divide-stone-100 dark:divide-stone-800">
                {list.map((t) => (
                  <TaskRow key={t.id} task={t} onOpen={onOpen} />
                ))}
              </ul>
            </div>
          );
        })}
      </div>

      {done.length > 0 && (
        <div className="mt-3 border-t border-stone-100 pt-2 dark:border-stone-800">
          <button className="btn-ghost w-full justify-start text-sm" onClick={() => setShowDone((v) => !v)}>
            {showDone ? "Hide" : "Show"} done ({done.length})
          </button>
          {showDone && (
            <ul className="divide-y divide-stone-100 dark:divide-stone-800">
              {done.map((t) => (
                <TaskRow key={t.id} task={t} onOpen={onOpen} />
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
