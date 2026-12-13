"use client";
import { useState } from "react";
import { Sheet } from "@/components/Sheet";
import { useData } from "@/components/DataProvider";
import { IconStar } from "@/components/icons";
import { AREA_META } from "@/lib/areas";
import { formatTimeOf } from "@/lib/time";
import type { Task } from "@/lib/types";
import { CheckCircle } from "./TaskRow";

export function Top3({ onOpen }: { onOpen: (t: Task) => void }) {
  const { tasks, dayPlan, setTop3, setDone } = useData();
  const [picking, setPicking] = useState(false);
  const ids = dayPlan?.top3 ?? [];
  const chosen = ids.map((id) => tasks.find((t) => t.id === id)).filter(Boolean) as Task[];
  const candidates = tasks.filter((t) => t.status !== "done");
  const doneCount = chosen.filter((t) => t.status === "done").length;

  return (
    <section aria-label="Top 3">
      <div className="mb-2 flex items-baseline justify-between px-1">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">
          Top 3 {chosen.length > 0 && <span className="tnum normal-case">· {doneCount}/{chosen.length}</span>}
        </h2>
        <button className="btn-ghost min-h-9 px-3 text-sm" onClick={() => setPicking(true)}>
          {chosen.length ? "Change" : "Pick"}
        </button>
      </div>

      {chosen.length === 0 ? (
        <button
          onClick={() => setPicking(true)}
          className="card flex min-h-24 w-full items-center justify-center gap-2 border-dashed text-lg text-stone-500"
        >
          <IconStar /> Pick up to 3 must-dos for today
        </button>
      ) : (
        <ol className="space-y-2">
          {chosen.map((t, i) => {
            const done = t.status === "done";
            return (
              <li key={t.id} className="card flex min-h-[72px] items-center gap-4 px-4 py-3">
                <span className="tnum w-5 text-xl font-bold text-stone-300 dark:text-stone-600">{i + 1}</span>
                <CheckCircle size="lg" done={done} onToggle={() => setDone(t.id, !done)} />
                <button className="min-w-0 flex-1 text-left" onClick={() => onOpen(t)}>
                  <div className={`text-xl font-semibold leading-tight md:text-2xl ${done ? "text-stone-400 line-through" : ""}`}>
                    {t.title}
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-sm text-stone-500">
                    <span className={`h-2.5 w-2.5 rounded-full ${AREA_META[t.area].dot}`} />
                    {AREA_META[t.area].label}
                    {t.start_at && <span className="tnum">· {formatTimeOf(t.start_at)}</span>}
                    {t.duration_min && <span className="tnum">· {t.duration_min}m</span>}
                  </div>
                </button>
              </li>
            );
          })}
        </ol>
      )}

      <Sheet open={picking} onClose={() => setPicking(false)} title="Top 3 for today">
        <p className="mb-3 text-sm text-stone-500">Tap up to three. These are the ones that make today a win.</p>
        {candidates.length === 0 && <p className="py-6 text-center text-stone-500">Add some tasks first.</p>}
        <ul className="space-y-2">
          {candidates.map((t) => {
            const on = ids.includes(t.id);
            const full = !on && ids.length >= 3;
            return (
              <li key={t.id}>
                <button
                  disabled={full}
                  onClick={() => setTop3(on ? ids.filter((x) => x !== t.id) : [...ids, t.id])}
                  className={`flex min-h-12 w-full items-center gap-3 rounded-xl border px-3 text-left disabled:opacity-40 ${
                    on ? "border-amber-400 bg-amber-50 dark:bg-amber-950/40" : "border-stone-200 dark:border-stone-700"
                  }`}
                >
                  <IconStar filled={on} className={on ? "text-amber-500" : "text-stone-400"} />
                  <span className={`h-2.5 w-2.5 rounded-full ${AREA_META[t.area].dot}`} />
                  <span className="flex-1">{t.title}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <button className="btn-primary mt-4 w-full" onClick={() => setPicking(false)}>
          Done
        </button>
      </Sheet>
    </section>
  );
}
