"use client";
import Link from "next/link";
import { useState } from "react";
import { useData } from "@/components/DataProvider";
import { TaskSheet } from "@/components/today/TaskSheet";
import { SlippingTile, WeekTile } from "@/components/tiles/Tiles";
import { SomedayRow } from "@/components/week/SomedayRow";
import { FocusHours } from "@/components/focus/FocusHours";
import { addDays, weekdayIndex } from "@/lib/time";

export default function WeekPage() {
  const { someday, bringToToday, deleteTask, slipping, today } = useData();
  const sunday = weekdayIndex(today) === 6;
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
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
      <FocusHours weekStart={addDays(today, -weekdayIndex(today))} title="Focus time this week" />
      <SlippingTile onOpen={(t) => setOpenId(t.id)} />
      <section className="card p-4">
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">Someday</h2>
          <span className="flex items-baseline gap-2">
            <span className="tnum text-sm text-stone-500">{someday.length}</span>
            {someday.length > 0 && (
              <button className="btn-ghost -my-2 min-h-10 px-2 text-sm" aria-pressed={editing} onClick={() => setEditing(!editing)}>
                {editing ? "Done" : "Edit"}
              </button>
            )}
          </span>
        </div>
        {someday.length === 0 ? (
          <p className="text-stone-500">Empty. Things you park with “Someday” land here.</p>
        ) : (
          <ul className="divide-y divide-stone-100 dark:divide-stone-800">
            {someday.map((t) => (
              <SomedayRow
                key={t.id}
                task={t}
                editing={editing}
                onOpen={() => setOpenId(t.id)}
                onToday={() => bringToToday(t.id)}
                onDelete={() => deleteTask(t.id)}
              />
            ))}
          </ul>
        )}
      </section>
      <TaskSheet task={openTask} onClose={() => setOpenId(null)} />
    </div>
  );
}
