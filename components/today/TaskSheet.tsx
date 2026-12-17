"use client";
import { useState } from "react";
import { Sheet } from "@/components/Sheet";
import { startFocus } from "@/components/focus/FocusTimer";
import { LENGTHS } from "@/lib/focus";
import { PencilOriginal } from "@/components/pencil/PencilOriginal";
import { TaskLinks } from "./TaskLinks";
import { useData } from "@/components/DataProvider";
import { AREA_META } from "@/lib/areas";
import { dueOnDay, isDayDeadline } from "@/lib/due";
import { ctDateOf, fromTimeInput, toTimeInput } from "@/lib/time";
import { AREAS, type Area, type Task } from "@/lib/types";

const DURATIONS = [10, 15, 30, 45, 60, 90, 120];

/** Edit a task and reach every action: done, Top 3, tomorrow, someday, delete. */
export function TaskSheet({ task, onClose }: { task: Task | null; onClose: () => void }) {
  if (!task) return null;
  return <TaskEditor key={task.id} task={task} onClose={onClose} />;
}

function TaskEditor({ task, onClose }: { task: Task; onClose: () => void }) {
  const { updateTask, setDone, pushToTomorrow, moveToSomeday, deleteTask, dayPlan, setTop3, today } = useData();
  const [title, setTitle] = useState(task.title);
  const [area, setArea] = useState<Area>(task.area);
  const [time, setTime] = useState(toTimeInput(task.start_at));
  const [duration, setDuration] = useState<number | null>(task.duration_min);
  const [priority, setPriority] = useState(task.priority ?? 2);
  const [notes, setNotes] = useState(task.notes ?? "");
  const [dueDay, setDueDay] = useState(task.due_at ? ctDateOf(task.due_at) : "");
  const [dueTime, setDueTime] = useState(task.due_at && !isDayDeadline(task.due_at) ? toTimeInput(task.due_at) : "");

  const top3 = dayPlan?.top3 ?? [];
  const inTop3 = top3.includes(task.id);
  const done = task.status === "done";

  const save = async () => {
    await updateTask(task.id, {
      title: title.trim() || task.title,
      area,
      start_at: time ? fromTimeInput(task.plan_date ?? today, time) : null,
      duration_min: duration,
      priority,
      notes: notes.trim() || null,
      due_at: dueDay ? (dueTime ? fromTimeInput(dueDay, dueTime) : dueOnDay(dueDay)) : null,
    });
    onClose();
  };
  const act = (fn: () => Promise<unknown>) => async () => {
    await fn();
    onClose();
  };

  return (
    <Sheet open onClose={onClose} title="Task">
      <div className="space-y-4">
        <input className="input text-lg font-medium" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Title" />

        {task.rollover_count >= 3 && (
          <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
            This one keeps slipping ({task.rollover_count} times). Park it in Someday?{" "}
            <button className="font-semibold underline" onClick={act(() => moveToSomeday(task.id))}>
              Move to Someday
            </button>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {AREAS.map((a) => (
            <button
              key={a}
              onClick={() => setArea(a)}
              className={`min-h-11 rounded-full px-4 text-sm font-medium ${
                area === a ? AREA_META[a].block : "bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-300"
              }`}
            >
              {AREA_META[a].label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm">
            <span className="mb-1 block text-stone-500">Time block</span>
            <div className="flex gap-2">
              <input type="time" step={900} className="input tnum" value={time} onChange={(e) => setTime(e.target.value)} />
              {time && (
                <button className="btn-ghost px-2 text-sm" onClick={() => setTime("")}>
                  Clear
                </button>
              )}
            </div>
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-stone-500">Takes</span>
            <select
              className="input tnum"
              value={duration ?? ""}
              onChange={(e) => setDuration(e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">—</option>
              {[...new Set([...DURATIONS, ...(duration ? [duration] : [])])]
                .sort((a, b) => a - b)
                .map((d) => (
                  <option key={d} value={d}>
                    {d < 60 ? `${d} min` : `${d / 60} hr`}
                  </option>
                ))}
            </select>
          </label>
        </div>

        <div className="text-sm">
          <span className="mb-1 block text-stone-500">Due by</span>
          <div className="flex flex-wrap items-center gap-2">
            <input type="date" className="input w-auto" aria-label="Due date" value={dueDay} min={dueDay && dueDay < today ? dueDay : today} onChange={(e) => setDueDay(e.target.value)} />
            {dueDay && (
              <input type="time" step={900} className="input tnum w-auto" aria-label="Due time (optional)" value={dueTime} onChange={(e) => setDueTime(e.target.value)} />
            )}
            {dueDay && (
              <button
                className="btn-ghost px-2 text-sm"
                onClick={() => {
                  setDueDay("");
                  setDueTime("");
                }}
              >
                No due date
              </button>
            )}
          </div>
          {dueDay && !dueTime && <p className="mt-1 text-xs text-stone-500">Due any time that day. Add a time to get a reminder before it.</p>}
        </div>

        <div className="flex gap-2">
          {[1, 2, 3].map((p) => (
            <button
              key={p}
              onClick={() => setPriority(p)}
              className={`btn flex-1 text-sm ${priority === p ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "bg-stone-100 dark:bg-stone-800"}`}
            >
              {p === 1 ? "High" : p === 2 ? "Medium" : "Low"}
            </button>
          ))}
        </div>

        <textarea className="input min-h-20" placeholder="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />

        {task.pencil_page_id && <PencilOriginal pageId={task.pencil_page_id} />}

        <TaskLinks task={task} />

        <button className="btn-primary w-full" onClick={save}>
          Save
        </button>

        {!done && (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Focus on this">
            <span className="text-sm text-stone-500">🎯 Focus</span>
            {LENGTHS.map((m) => (
              <button
                key={m}
                className="btn-outline min-h-10 px-3 text-sm"
                onClick={() => {
                  startFocus({ id: task.id, title: title.trim() || task.title, area }, m);
                  onClose();
                }}
              >
                {m} min
              </button>
            ))}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <button className="btn-outline" onClick={act(() => setDone(task.id, !done))}>
            {done ? "Mark not done" : "Done"}
          </button>
          {task.plan_date === today && !done && (
            <button
              className="btn-outline"
              disabled={!inTop3 && top3.length >= 3}
              onClick={act(() => setTop3(inTop3 ? top3.filter((id) => id !== task.id) : [...top3, task.id]))}
            >
              {inTop3 ? "Remove from Top 3" : "Add to Top 3"}
            </button>
          )}
          <button className="btn-outline" onClick={act(() => pushToTomorrow(task.id))}>
            Tomorrow
          </button>
          <button className="btn-outline" onClick={act(() => moveToSomeday(task.id))}>
            Someday
          </button>
          <button
            className="btn-outline text-red-600 dark:text-red-400"
            onClick={() => {
              if (
                task.card_ref &&
                !window.confirm("Remove this reminder? It won't come back. Card Vault still shows the card as not shipped; if you shipped it, tap Done instead to mark it Shipped there.")
              )
                return;
              void act(() => deleteTask(task.id))();
            }}
          >
            Delete
          </button>
        </div>
      </div>
    </Sheet>
  );
}
