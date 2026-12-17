"use client";
import { DAY_SHORT } from "@/lib/event-series";

/** Tap the weekdays a weekly meeting is on (at least one stays picked). */
export function DayPicker({ days, onChange }: { days: number[]; onChange: (days: number[]) => void }) {
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label="Repeats on">
      {DAY_SHORT.map((label, i) => {
        const d = i + 1;
        const on = days.includes(d);
        return (
          <button
            key={d}
            type="button"
            aria-pressed={on}
            aria-label={label}
            onClick={() => {
              const next = on ? days.filter((x) => x !== d) : [...days, d].sort((a, b) => a - b);
              if (next.length) onChange(next);
            }}
            className={`min-h-10 min-w-10 rounded-full text-sm font-medium ${on ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-300"}`}
          >
            {label.slice(0, 2)}
          </button>
        );
      })}
    </div>
  );
}
