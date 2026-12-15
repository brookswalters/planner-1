"use client";
import Link from "next/link";
import { useState } from "react";
import { useData } from "@/components/DataProvider";
import { TaskSheet } from "@/components/today/TaskSheet";
import { SlippingTile, WeekTile } from "@/components/tiles/Tiles";
import { AREA_META } from "@/lib/areas";
import { weekdayIndex } from "@/lib/time";

export default function WeekPage() {
  const { someday, bringToToday, deleteTask, slipping, today } = useData();
  const sunday = weekdayIndex(today) === 6;
  const [openId, setOpenId] = useState<string | null>(null);
  const openTask = openId ? (someday.find((t) => t.id === openId) ?? slipping.find((t) => t.id === openId) ?? null) : null;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Week</h1>
        <div className="flex gap-2">
          <Link href="/calendar" className="btn-outline">
            Calendar
          </Link>
          <Link href="/review" className={sunday ? "btn-primary" : "btn-outline"}>
            Weekly review
          </Link>
        </div>
      </div>
      <WeekTile />
      <SlippingTile onOpen={(t) => setOpenId(t.id)} />
      <section className="card p-4">
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">Someday</h2>
          <span className="tnum text-sm text-stone-500">{someday.length}</span>
        </div>
        {someday.length === 0 ? (
          <p className="text-stone-500">Empty. Things you park with “Someday” land here.</p>
        ) : (
          <ul className="divide-y divide-stone-100 dark:divide-stone-800">
            {someday.map((t) => (
              <li key={t.id} className="flex min-h-14 items-center gap-2">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${AREA_META[t.area].dot}`} />
                <button className="min-w-0 flex-1 truncate text-left" onClick={() => setOpenId(t.id)}>
                  {t.title}
                </button>
                <button className="btn-outline min-h-10 px-3 text-sm" onClick={() => bringToToday(t.id)}>
                  → Today
                </button>
                <button className="btn-ghost min-h-10 px-3 text-sm text-red-600" onClick={() => deleteTask(t.id)}>
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <TaskSheet task={openTask} onClose={() => setOpenId(null)} />
    </div>
  );
}
