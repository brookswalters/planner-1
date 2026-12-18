"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { supabaseBrowser } from "@/lib/supabase/client";
import { daysBetween } from "@/lib/time";
import { tripForToday, tripPhase, tripProgress, type Trip, type TripItem } from "@/lib/trips";

/** Today: a countdown to the next trip (within 30 days) with packing and to-dos left, or "Day 2 of 5" while away. */
export function TripTile() {
  const { userId, today, tasksVersion } = useData();
  const [trip, setTrip] = useState<Trip | null>(null);
  const [items, setItems] = useState<TripItem[]>([]);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    const sb = supabaseBrowser();
    sb.from("trips")
      .select("*")
      .not("start_on", "is", null)
      .then(async ({ data }) => {
        const t = tripForToday((data ?? []) as Trip[], today);
        if (!live) return;
        setTrip(t);
        if (!t) return;
        const { data: its } = await sb.from("trip_items").select("id, trip_id, kind, title, category, due_on, done, sort").eq("trip_id", t.id);
        if (live) setItems((its ?? []) as TripItem[]);
      });
    return () => {
      live = false;
    };
  }, [userId, today, tasksVersion]);
  if (!trip?.start_on) return null;
  const p = tripProgress(items);
  const end = trip.end_on ?? trip.start_on;
  const now = tripPhase(trip, today) === "now";
  const n = daysBetween(today, trip.start_on);
  const left = [p.pack ? `${p.packed}/${p.pack} packed` : "", p.todo - p.done > 0 ? `${p.todo - p.done} to-do${p.todo - p.done === 1 ? "" : "s"} left` : ""].filter(Boolean).join(" · ");
  return (
    <section className="card space-y-1 p-4" aria-label="Trip">
      <div className="flex items-baseline justify-between gap-2">
        <Link href="/trips" className="min-w-0 truncate font-semibold underline-offset-2 hover:underline">
          ✈️ {trip.destination}
        </Link>
        <span className="tnum shrink-0 text-sm font-medium text-sky-700 dark:text-sky-300">
          {now ? `Day ${daysBetween(trip.start_on, today) + 1} of ${daysBetween(trip.start_on, end) + 1}` : n === 1 ? "Tomorrow" : `In ${n} days`}
        </span>
      </div>
      {!now && p.pack > 0 && (
        <div className="h-2 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800" role="progressbar" aria-label="Packed" aria-valuemin={0} aria-valuemax={p.pack} aria-valuenow={p.packed}>
          <div className="h-full rounded-full bg-sky-500" style={{ width: `${Math.round((p.packed / p.pack) * 100)}%` }} />
        </div>
      )}
      <p className="text-sm text-stone-500">
        {now ? (today === end ? "Heading home today." : `Home in ${daysBetween(today, end)} day${daysBetween(today, end) === 1 ? "" : "s"}.`) : left || "Nothing packed yet."}
        {!now && !p.pack && (
          <>
            {" "}
            <Link href="/trips" className="underline underline-offset-2">
              Start the packing list →
            </Link>
          </>
        )}
      </p>
    </section>
  );
}
