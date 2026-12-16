"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { backupDue } from "@/lib/backup";
import { firstKey, lastKey, num, snoozeKey } from "./backupStore";

/** Today: once a month, a nudge to download a backup. */
export function BackupNudge() {
  const { userId } = useData();
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!userId) return;
    const t = setTimeout(() => {
      const now = Date.now();
      if (!num(firstKey(userId))) localStorage.setItem(firstKey(userId), String(now));
      setShow(backupDue(num(lastKey(userId)), num(snoozeKey(userId)), now, num(firstKey(userId)) ?? now));
    }, 0);
    return () => clearTimeout(t);
  }, [userId]);
  if (!show || !userId) return null;
  return (
    <section className="card flex flex-wrap items-center gap-3 p-4" aria-label="Back up your data">
      <div className="min-w-0 flex-1 basis-48">
        <h2 className="font-semibold">Back up your data</h2>
        <p className="text-sm text-stone-500">It&rsquo;s been a month. Download a copy of everything to keep somewhere private.</p>
      </div>
      <div className="flex shrink-0 gap-2">
        <button
          className="btn-ghost"
          onClick={() => {
            localStorage.setItem(snoozeKey(userId), String(Date.now() + 7 * 864e5));
            setShow(false);
          }}
        >
          Later
        </button>
        <Link href="/settings#backup" className="btn-primary">
          Back up
        </Link>
      </div>
    </section>
  );
}
