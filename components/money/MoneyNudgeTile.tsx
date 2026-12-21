"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { ALERT_DAYS, daysSince, STALE_DAYS } from "@/lib/money-alerts";
import { addDaysISO } from "@/lib/money";
import { supabaseBrowser } from "@/lib/supabase/client";

const laterKey = (uid: string) => `lifehub:money-nudge-later:${uid}`;

/** Today: "Time to import from Rocket Money" and "N charges to check". Counts only; no amounts on Today. */
export function MoneyNudgeTile() {
  const { userId, today } = useData();
  const [state, setState] = useState<{ days: number | null; alerts: number } | null>(null);
  useEffect(() => {
    if (!userId || localStorage.getItem(laterKey(userId)) === today) return;
    let live = true;
    void (async () => {
      const sb = supabaseBrowser();
      const [{ data: s }, { count }, { data: newest }] = await Promise.all([
        sb.from("money_settings").select("set_up_at, import_remind, last_import_at").maybeSingle(),
        sb.from("transactions").select("id", { count: "exact", head: true }).not("alert", "is", null).eq("alert_ok", false).gte("posted_on", addDaysISO(today, -ALERT_DAYS)),
        sb.from("transactions").select("created_at").in("source", ["csv", "rocket", "import"]).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      ]);
      if (!live || !s?.set_up_at) return;
      const last = (s.last_import_at as string | null) ?? (newest?.created_at as string | undefined) ?? null;
      const days = last && s.import_remind !== false ? daysSince(last.slice(0, 10), today) : null;
      setState({ days: days !== null && days >= STALE_DAYS ? days : null, alerts: count ?? 0 });
    })();
    return () => {
      live = false;
    };
  }, [userId, today]);
  if (!state || !userId || (state.days === null && !state.alerts)) return null;
  const later = () => {
    localStorage.setItem(laterKey(userId), today);
    setState(null);
  };
  return (
    <section className="card p-4" aria-label="Money to update">
      <p className="font-semibold">Money</p>
      <ul className="mt-1 space-y-0.5 text-sm">
        {state.days !== null && <li>Last Rocket Money import was {state.days} days ago. Export a CSV and import it.</li>}
        {state.alerts > 0 && (
          <li>
            {state.alerts} charge{state.alerts === 1 ? "" : "s"} to check
          </li>
        )}
      </ul>
      <div className="mt-2 flex gap-2">
        <Link className="btn-outline" href={state.alerts ? "/money?tab=spending" : "/money"}>
          Open Money
        </Link>
        <button className="btn-ghost" onClick={later}>
          Later
        </button>
      </div>
    </section>
  );
}
