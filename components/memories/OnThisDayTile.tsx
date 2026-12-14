"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { KIND_META, type Memory } from "@/lib/memories";
import { supabaseBrowser } from "@/lib/supabase/client";

/** Today: memories from this date in past years. Hidden when there are none. */
export function OnThisDayTile() {
  const { userId, today } = useData();
  const [list, setList] = useState<Memory[]>([]);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    supabaseBrowser()
      .from("memories")
      .select("*")
      .lt("happened_on", today)
      .eq("month_day", today.slice(5))
      .order("happened_on", { ascending: false })
      .limit(5)
      .then(({ data, error }) => {
        if (live && !error) setList((data ?? []) as Memory[]);
      });
    return () => {
      live = false;
    };
  }, [userId, today]);
  if (!list.length) return null;
  const thisYear = +today.slice(0, 4);
  return (
    <Link href="/memories" className="card block p-4 transition hover:border-stone-300 dark:hover:border-stone-700" aria-label="On this day">
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">On this day</h2>
      <ul className="space-y-1.5">
        {list.map((m) => {
          const ago = thisYear - +m.happened_on.slice(0, 4);
          return (
            <li key={m.id} className="flex gap-2">
              <span aria-hidden>{KIND_META[m.kind].emoji}</span>
              <span className="min-w-0 flex-1">
                <span className="font-medium">{m.title}</span>
                <span className="text-stone-500">
                  {" "}
                  · {ago} year{ago === 1 ? "" : "s"} ago{m.people.length ? ` with ${m.people.join(", ")}` : ""}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </Link>
  );
}
