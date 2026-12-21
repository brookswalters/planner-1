"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import type { Car } from "@/lib/car";
import { longish, type Doc } from "@/lib/documents";
import { passportNote, stage, upcomingRenewals, type Renewal, type Trip } from "@/lib/renewals";
import { supabaseBrowser } from "@/lib/supabase/client";

const TONE = {
  late: "text-red-700 dark:text-red-400",
  final: "text-amber-700 dark:text-amber-400",
  start: "text-amber-700 dark:text-amber-400",
  none: "text-stone-500",
};

export function whenText(r: Pick<Renewal, "days" | "day">) {
  if (r.days < 0) return `${-r.days} day${r.days === -1 ? "" : "s"} ago`;
  if (r.days === 0) return "Today";
  if (r.days <= 60) return `In ${r.days} day${r.days === 1 ? "" : "s"}`;
  return longish(r.day);
}

/** Top of Documents: everything that runs out in the next 12 months (car dates too), and the passport check. */
export function RenewalsCard({ docs, onRenew, onEdit }: { docs: Doc[]; onRenew: (d: Doc) => void; onEdit: (d: Doc) => void }) {
  const { userId, today } = useData();
  const [cars, setCars] = useState<Car[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    const sb = supabaseBrowser();
    Promise.all([sb.from("cars").select("*").eq("active", true), sb.from("trips").select("id, destination, start_on, end_on").gte("start_on", today)]).then(([c, t]) => {
      if (!live) return;
      setCars((c.data ?? []) as Car[]);
      setTrips((t.data ?? []) as Trip[]);
    });
    return () => {
      live = false;
    };
  }, [userId, today]);

  const list = upcomingRenewals(docs, cars, today);
  const passport = passportNote(docs, trips, today);
  if (!list.length && !passport) return null;
  return (
    <section className="card p-0" aria-label="Renewals">
      <h2 className="px-4 pb-1 pt-3 text-sm font-semibold uppercase tracking-wide text-stone-500">Renewals · next 12 months</h2>
      {passport && (
        <p className="mx-4 my-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200" role="note">
          🛂 Your passport runs out {longish(passport.passport.expires_on!)}. Many countries want it good for 6 months after you leave, so renew it before{" "}
          {passport.trips.map((t) => `${t.destination} (${longish(t.start_on!)})`).join(", ")} if {passport.trips.length === 1 ? "this trip needs" : "any of these trips need"} a passport.
        </p>
      )}
      <ul className="divide-y divide-stone-100 dark:divide-stone-800">
        {list.map((r) => {
          const s = stage(r) ?? "none";
          return (
            <li key={r.key} className="flex min-h-14 items-center gap-2 px-4 py-2">
              {r.doc ? (
                <button className="min-w-0 flex-1 text-left" onClick={() => onEdit(r.doc!)} aria-label={`Edit ${r.title}`}>
                  <Row r={r} tone={TONE[s]} />
                </button>
              ) : (
                <Link className="min-w-0 flex-1" href={r.href}>
                  <Row r={r} tone={TONE[s]} />
                </Link>
              )}
              {r.doc?.renew_months && s !== "none" ? (
                <button className="btn-outline min-h-10 shrink-0 px-3 text-sm" onClick={() => onRenew(r.doc!)} aria-label={`Renewed ${r.title}`}>
                  Renewed ✓
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Row({ r, tone }: { r: Renewal; tone: string }) {
  return (
    <>
      <span className="block truncate font-medium">{r.title}</span>
      <span className={`block truncate text-sm ${tone}`}>
        {r.what} · {whenText(r)}
        {r.doc?.renew_months ? ` · repeats every ${r.doc.renew_months % 12 === 0 ? `${r.doc.renew_months / 12} yr` : `${r.doc.renew_months} mo`}` : ""}
      </span>
    </>
  );
}
