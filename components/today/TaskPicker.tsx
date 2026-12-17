"use client";
import { useState } from "react";
import { prettyDate } from "@/lib/time";
import type { TaskStatus } from "@/lib/types";

export type PickTask = { id: string; title: string; status: TaskStatus; plan_date: string | null; parent_id: string | null; wait_ids?: string[] | null };

/** Search your open tasks and pick one (or tick a few). Shown inline, under the button that opened it. */
export function TaskPicker({
  label,
  tasks,
  today,
  multiple,
  action,
  onPick,
  onCancel,
}: {
  label: string;
  tasks: PickTask[];
  today: string;
  multiple: boolean;
  /** The confirm button: "Attach" -> "Attach 2". */
  action: string;
  onPick: (ids: string[]) => void;
  onCancel: () => void;
}) {
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = tasks.filter((t) => words.every((w) => t.title.toLowerCase().includes(w))).slice(0, 40);
  return (
    <div className="space-y-2 rounded-xl border border-stone-200 bg-white p-2 dark:border-stone-700 dark:bg-stone-900" role="group" aria-label={label}>
      <input className="input" autoFocus placeholder="Search your tasks" value={q} onChange={(e) => setQ(e.target.value)} aria-label={`Search: ${label}`} />
      <ul className="max-h-64 overflow-y-auto">
        {shown.map((t) => {
          const on = picked.includes(t.id);
          return (
            <li key={t.id}>
              <button
                className={`flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left ${on ? "bg-stone-100 dark:bg-stone-800" : ""}`}
                aria-pressed={multiple ? on : undefined}
                onClick={() => (multiple ? setPicked((p) => (on ? p.filter((x) => x !== t.id) : [...p, t.id])) : onPick([t.id]))}
              >
                {multiple && (
                  <span
                    aria-hidden
                    className={`flex size-5 shrink-0 items-center justify-center rounded border text-xs ${on ? "border-stone-900 bg-stone-900 text-white dark:border-white dark:bg-white dark:text-stone-900" : "border-stone-400"}`}
                  >
                    {on ? "✓" : ""}
                  </span>
                )}
                <span className="min-w-0 flex-1 truncate">{t.title}</span>
                <span className="shrink-0 text-xs text-stone-500">{t.plan_date ? prettyDate(t.plan_date, today) : "Someday"}</span>
              </button>
            </li>
          );
        })}
        {!shown.length && <li className="px-2 py-3 text-sm text-stone-500">No open tasks match.</li>}
      </ul>
      <div className="flex justify-end gap-2">
        <button className="btn-ghost text-sm" onClick={onCancel}>
          Cancel
        </button>
        {multiple && (
          <button className="btn-primary text-sm" disabled={!picked.length} onClick={() => onPick(picked)}>
            {picked.length ? `${action} ${picked.length}` : action}
          </button>
        )}
      </div>
    </div>
  );
}
