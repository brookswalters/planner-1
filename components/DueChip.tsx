"use client";
import { DUE_TONE, dueLabel, moveDue } from "@/lib/due";
import { ctDateOf } from "@/lib/time";

/** "＋ Due date" or "Due Fri": tap to pick the day it's due by (a time it already has is kept). */
export function DueChip({ due, today, name, onChange }: { due: string | null; today: string; name: string; onChange: (due: string | null) => void }) {
  const label = due ? dueLabel(due, today) : null;
  return (
    <span className="inline-flex items-center">
      <label
        className={`relative flex min-h-9 cursor-pointer items-center rounded-full px-3 text-sm focus-within:ring-2 focus-within:ring-stone-400 ${
          label ? DUE_TONE[label.tone] : "bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-300"
        } ${due ? "rounded-r-none pr-2" : ""}`}
      >
        <span aria-hidden>{label ? `⏰ ${label.text}` : "＋ Due date"}</span>
        <input
          type="date"
          aria-label={`Due date for ${name || "this task"}`}
          value={due ? ctDateOf(due) : ""}
          min={today}
          onChange={(e) => onChange(e.target.value ? moveDue(due, e.target.value) : null)}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </label>
      {due && label && (
        <button
          onClick={() => onChange(null)}
          className={`min-h-9 rounded-r-full pl-1 pr-2.5 text-sm ${DUE_TONE[label.tone]}`}
          aria-label={`Remove the due date from ${name || "this task"}`}
        >
          ✕
        </button>
      )}
    </span>
  );
}
