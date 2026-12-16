"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { planWeekStart, showPlanNudge } from "@/lib/plan-week";
import { cleanPriorities } from "@/lib/review";
import { supabaseBrowser } from "@/lib/supabase/client";

/** Today, on the weekend: a nudge to plan next week until its 3 priorities are set. */
export function PlanNudgeTile() {
  const { userId, today } = useData();
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!userId || !showPlanNudge(today, false)) return;
    let live = true;
    supabaseBrowser()
      .from("week_plans")
      .select("priorities")
      .eq("week_start", planWeekStart(today))
      .maybeSingle()
      .then(({ data }) => live && setShow(showPlanNudge(today, cleanPriorities(data?.priorities).length > 0)));
    return () => {
      live = false;
    };
  }, [userId, today]);
  if (!show) return null;
  return (
    <section className="card flex flex-wrap items-center gap-3 border-l-4 border-l-green-600 p-4" aria-label="Plan next week">
      <div className="min-w-0 flex-1 basis-48">
        <h2 className="font-semibold">Plan next week</h2>
        <p className="text-sm text-stone-500">Ten minutes: pick the week&rsquo;s 3 and give loose tasks a day.</p>
      </div>
      <Link href="/plan" className="btn-primary shrink-0">
        Plan it
      </Link>
    </section>
  );
}
