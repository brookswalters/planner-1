"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { resetDue, resetYear } from "@/lib/new-year";
import { doneKey } from "./ResetView";

const laterKey = (uid: string) => `lifehub:reset-later:${uid}`;

/** Today, Dec 26 – Jan 14: an offer to run the new-year reset (until you finish it or say not this year). */
export function ResetTile() {
  const { userId, today } = useData();
  const year = resetYear(today);
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!userId || !resetDue(today)) return;
    const t = setTimeout(() => setShow(localStorage.getItem(doneKey(userId)) !== String(year) && localStorage.getItem(laterKey(userId)) !== String(year)), 0);
    return () => clearTimeout(t);
  }, [userId, today, year]);
  if (!show || !userId) return null;
  return (
    <section className="card p-4" aria-label="New-year reset">
      <p className="font-semibold">Start {year} clean</p>
      <p className="mt-1 text-sm text-stone-500">A few minutes: slipping tasks, old Someday items, finished projects, bills, budgets and habits. Skip any step.</p>
      <div className="mt-2 flex gap-2">
        <Link className="btn-outline" href="/reset">
          Start the reset
        </Link>
        <button
          className="btn-ghost"
          onClick={() => {
            localStorage.setItem(laterKey(userId), String(year));
            setShow(false);
          }}
        >
          Not this year
        </button>
      </div>
    </section>
  );
}
