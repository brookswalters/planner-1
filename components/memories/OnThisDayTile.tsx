"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { KIND_META, type Memory } from "@/lib/memories";
import { supabaseBrowser } from "@/lib/supabase/client";

type Line = { id: string; day: string; line: string };

/** Today: memories and journal lines from this date in past years. Hidden when there are none. */
export function OnThisDayTile() {
  const { userId, today } = useData();
  const [list, setList] = useState<Memory[]>([]);
  const [lines, setLines] = useState<Line[]>([]);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    const sb = supabaseBrowser();
    sb.from("memories")
      .select("*")
      .lt("happened_on", today)
      .eq("month_day", today.slice(5))
      .order("happened_on", { ascending: false })
      .limit(5)
      .then(({ data, error }) => {
        if (live && !error) setList((data ?? []) as Memory[]);
      });
    // Journal lines (no-op before Personal is set up).
    sb.from("journal")
      .select("id, day, line")
      .lt("day", `${today.slice(0, 4)}-01-01`)
      .eq("month_day", today.slice(5))
      .not("line", "is", null)
      .order("day", { ascending: false })
      .limit(5)
      .then(({ data, error }) => {
        if (live && !error) setLines((data ?? []) as Line[]);
      });
    return () => {
      live = false;
    };
  }, [userId, today]);
  if (!list.length && !lines.length) return null;
  const thisYear = +today.slice(0, 4);
  const ago = (d: string) => {
    const n = thisYear - +d.slice(0, 4);
    return `${n} year${n === 1 ? "" : "s"} ago`;
  };
  return (
    <section className="card p-4" aria-label="On this day">
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">On this day</h2>
      <ul className="space-y-1.5">
        {list.map((m) => (
          <li key={m.id}>
            <Link href="/memories" className="flex min-h-11 items-center gap-2 hover:underline">
              <span aria-hidden>{KIND_META[m.kind].emoji}</span>
              <span className="min-w-0 flex-1">
                <span className="font-medium">{m.title}</span>
                <span className="text-stone-500">
                  {" "}
                  · {ago(m.happened_on)}
                  {m.people.length ? ` with ${m.people.join(", ")}` : ""}
                </span>
              </span>
            </Link>
          </li>
        ))}
        {lines.map((l) => (
          <li key={l.id}>
            <Link href="/journal" className="flex gap-2 hover:underline">
              <span aria-hidden>📝</span>
              <span className="min-w-0 flex-1">
                <span>&ldquo;{l.line}&rdquo;</span>
                <span className="text-stone-500"> · {ago(l.day)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
