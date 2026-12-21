"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { addMonths, monthLabel, monthOf } from "@/lib/money";
import { wrapDue, wrapMonth } from "@/lib/money-wrapup";
import { supabaseBrowser } from "@/lib/supabase/client";

const seenKey = (uid: string) => `lifehub:money-wrap-seen:${uid}`;

/** Today, first week of the month: "Your <month> money wrap-up is ready". No amounts on Today. */
export function MoneyWrapTile() {
  const { userId, today } = useData();
  const [ym, setYm] = useState<string | null>(null);
  useEffect(() => {
    const month = wrapMonth(today);
    if (!userId || !wrapDue(today) || localStorage.getItem(seenKey(userId)) === month) return;
    let live = true;
    void (async () => {
      const sb = supabaseBrowser();
      const [{ data: s }, { count }] = await Promise.all([
        sb.from("money_settings").select("set_up_at").maybeSingle(),
        sb
          .from("transactions")
          .select("id", { count: "exact", head: true })
          .gte("posted_on", `${month}-01`)
          .lt("posted_on", `${addMonths(month, 1)}-01`),
      ]);
      if (live && s?.set_up_at && (count ?? 0) > 0) setYm(month);
    })();
    return () => {
      live = false;
    };
  }, [userId, today]);
  if (!ym || !userId || monthOf(today) === ym) return null;
  const seen = () => {
    localStorage.setItem(seenKey(userId), ym);
    setYm(null);
  };
  const name = monthLabel(ym).split(" ")[0];
  return (
    <section className="card p-4" aria-label="Money wrap-up">
      <p className="font-semibold">Your {name} money wrap-up is ready</p>
      <p className="mt-1 text-sm text-stone-500">Budgets, top spending and subscription changes from last month.</p>
      <div className="mt-2 flex gap-2">
        <Link className="btn-outline" href="/money?tab=wrapup" onClick={seen}>
          Open wrap-up
        </Link>
        <button className="btn-ghost" onClick={seen}>
          Dismiss
        </button>
      </div>
    </section>
  );
}
