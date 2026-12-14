"use client";
import Link from "next/link";
import { useData } from "@/components/DataProvider";
import { weekdayIndex } from "@/lib/time";
import { CheckCircle } from "./TaskRow";

/** This week's 3 priorities, set in the weekly review. */
export function WeekPriorities() {
  const { priorities, togglePriority, today, ready, profile } = useData();
  if (!ready) return null;
  if (!priorities.length) {
    // Nudge only on Sunday and Monday, and not for the lists-first home.
    const wd = weekdayIndex(today);
    if (profile?.home === "lists" || (wd !== 6 && wd !== 0)) return null;
    return (
      <Link href="/review" className="card flex min-h-14 items-center justify-between gap-2 border-dashed px-4 text-stone-600 dark:text-stone-400">
        <span>{wd === 6 ? "Sunday: review your week and pick next week's 3" : "Pick this week's 3 priorities"}</span>
        <span aria-hidden>→</span>
      </Link>
    );
  }
  const done = priorities.filter((p) => p.done).length;
  return (
    <section aria-label="This week's priorities" className="card px-4 py-3">
      <div className="mb-1 flex items-baseline justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">
          This week <span className="tnum normal-case">· {done}/{priorities.length}</span>
        </h2>
        <Link href="/review" className="text-sm text-stone-500 underline-offset-2 hover:underline">
          Review
        </Link>
      </div>
      <ul>
        {priorities.map((p, i) => (
          <li key={i} className="flex min-h-12 items-center gap-3">
            <CheckCircle done={p.done} onToggle={() => togglePriority(i)} />
            <span className={p.done ? "text-stone-400 line-through" : ""}>{p.text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
