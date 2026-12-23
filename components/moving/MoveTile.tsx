"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { supabaseBrowser } from "@/lib/supabase/client";
import { countdown, currentMove, todaySteps, type Move, type MoveItem } from "@/lib/moving";
import { daysBetween, prettyDateYear } from "@/lib/time";

/** Today: within 90 days of move day (or with steps overdue), the countdown and what's due this week. */
export function MoveTile() {
  const { userId, today, tasksVersion } = useData();
  const [move, setMove] = useState<Move | null>(null);
  const [items, setItems] = useState<MoveItem[]>([]);
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    const sb = supabaseBrowser();
    void (async () => {
      const { data, error } = await sb.from("moves").select("*").eq("done", false);
      if (!live || error) return;
      const m = currentMove((data ?? []) as Move[]);
      setMove(m);
      if (!m) return;
      const { data: its } = await sb.from("move_items").select("*").eq("move_id", m.id).eq("kind", "step");
      if (live) setItems((its ?? []) as MoveItem[]);
    })();
    return () => {
      live = false;
    };
  }, [userId, today, tasksVersion, v]);
  if (!move || !userId) return null;
  const days = daysBetween(today, move.move_on);
  const due = todaySteps(move, items, today, userId);
  if (days > 90 && !due.length) return null;
  if (days < -30) return null;
  const tick = async (it: MoveItem) => {
    await supabaseBrowser().from("move_items").update({ done: true, done_by: userId }).eq("id", it.id);
    setV((x) => x + 1);
  };
  return (
    <section className="card space-y-2 p-4" aria-label="Moving">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">🚚 Moving {countdown(days)}</h2>
        <Link href="/moving" className="text-sm text-stone-500 underline">
          Plan
        </Link>
      </div>
      {due.length ? (
        <ul className="space-y-1">
          {due.slice(0, 4).map((it) => (
            <li key={it.id} className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5 size-4 shrink-0" onChange={() => void tick(it)} aria-label={`Done: ${it.title}`} />
              <span className="min-w-0 flex-1">
                {it.title}
                <span className={`ml-1 text-xs ${it.due < today ? "text-red-700 dark:text-red-400" : "text-stone-500"}`}>
                  · {it.due < today ? "overdue" : it.due === today ? "today" : prettyDateYear(it.due, today)}
                </span>
              </span>
            </li>
          ))}
          {due.length > 4 && <li className="text-xs text-stone-500">and {due.length - 4} more this week</li>}
        </ul>
      ) : (
        <p className="text-sm text-stone-500">Nothing due this week.</p>
      )}
    </section>
  );
}
