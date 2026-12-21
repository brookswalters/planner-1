"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { checkLine, checkupList, todayCheckups, type CheckItem, type Checkup } from "@/lib/checkups";
import type { Provider, Visit } from "@/lib/health";
import { supabaseBrowser } from "@/lib/supabase/client";
import { prettyDateYear } from "@/lib/time";

const seenKey = (uid: string) => `lifehub:checkup-seen:${uid}`;
const mark = (i: CheckItem) => `${i.day}:${i.state}`;
function readSeen(uid: string): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(seenKey(uid)) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}

/**
 * Today: check-ups coming up in the next 30 days or already due, so there's time to book. A doctor with an open
 * "Book a checkup" task is left to that task. Got it hides a row until it's due (or past due). No push.
 */
export function CheckupsTile() {
  const { userId, today, tasksVersion } = useData();
  const [rows, setRows] = useState<CheckItem[] | null>(null);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    const sb = supabaseBrowser();
    Promise.all([
      sb.from("health_providers").select("*").not("checkup_every_months", "is", null),
      sb.from("health_visits").select("id, provider_id, visit_on, visit_time, reason, notes, task_id").not("provider_id", "is", null).order("visit_on", { ascending: false }).limit(500),
      sb.from("health_checkups").select("id, name, every_months, last_on, notes"),
      sb.from("tasks").select("health_provider_id").eq("health_task", "checkup").in("status", ["todo", "doing"]),
    ]).then(([p, v, c, t]) => {
      if (!live || p.error) return;
      const open = new Set(((t.data ?? []) as { health_provider_id: string | null }[]).map((x) => x.health_provider_id ?? ""));
      const list = checkupList((p.data ?? []) as Provider[], (v.data ?? []) as Visit[], c.error ? [] : ((c.data ?? []) as Checkup[]), today);
      const seen = readSeen(userId);
      setRows(todayCheckups(list, open).filter((i) => seen[i.key] !== mark(i)));
    });
    return () => {
      live = false;
    };
  }, [userId, today, tasksVersion]);

  if (!rows?.length || !userId) return null;
  const gotIt = (i: CheckItem) => {
    const seen = readSeen(userId);
    seen[i.key] = mark(i);
    localStorage.setItem(seenKey(userId), JSON.stringify(seen));
    setRows((rs) => (rs ?? []).filter((x) => x.key !== i.key));
  };
  const shown = rows.slice(0, 3);
  return (
    <section className="card p-4" aria-label="Check-ups">
      <p className="font-semibold">Check-ups to book</p>
      <ul className="mt-1 space-y-2">
        {shown.map((i) => (
          <li key={i.key} className="flex items-center gap-2">
            <span aria-hidden>{i.emoji}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{i.name}</p>
              <p className="text-sm text-stone-500">{checkLine(i, (d) => prettyDateYear(d, today))}</p>
            </div>
            <button className="btn-ghost min-h-10 px-2 text-sm" onClick={() => gotIt(i)} aria-label={`Got it: ${i.name}`}>
              Got it
            </button>
          </li>
        ))}
      </ul>
      <Link className="mt-2 inline-block text-sm text-stone-500 underline" href="/health">
        {rows.length > shown.length ? `See all ${rows.length} in Health` : "Open Health"}
      </Link>
    </section>
  );
}
