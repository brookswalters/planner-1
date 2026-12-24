"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { afford, budgetFrom, type Budget } from "@/lib/afford";
import { dollars, monthly, moveIn, type AptListing } from "@/lib/apartments";
import type { Recurring } from "@/lib/money";
import { supabaseBrowser } from "@/lib/supabase/client";

const SHARE = "apt-rent-share";

/** Your own bills and paychecks from Money (only yours: Money is private), plus your share of rent kept on this device. */
export function useRentCheck(userId: string | null | undefined, paired: boolean) {
  const [budget, setBudget] = useState<Budget | null>(null);
  const [cash, setCash] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  // Saved on this device once you change it; until then half when you're paired, all of it when not.
  const [saved, setSaved] = useState<number | null>(() => {
    const v = typeof window === "undefined" ? null : localStorage.getItem(SHARE);
    return v != null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null;
  });
  const share = saved ?? (paired ? 50 : 100);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    const sb = supabaseBrowser();
    void (async () => {
      const [rR, sR] = await Promise.all([
        sb.from("money_recurring").select("*").eq("user_id", userId).eq("active", true),
        sb.from("money_settings").select("checking_account_id").eq("user_id", userId).maybeSingle(),
      ]);
      let bal: number | null = null;
      const chk = (sR.data as { checking_account_id: string | null } | null)?.checking_account_id;
      if (chk) {
        const { data } = await sb.from("accounts").select("balance").eq("id", chk).maybeSingle();
        bal = data ? Number(data.balance) : null;
      }
      if (!live) return;
      setBudget(rR.error ? null : budgetFrom((rR.data ?? []) as Recurring[]));
      setCash(bal);
      setLoaded(true);
    })();
    return () => {
      live = false;
    };
  }, [userId]);
  const setShare = (v: number) => {
    setSaved(v);
    localStorage.setItem(SHARE, String(v));
  };
  return { budget: budget && budget.income > 0 ? budget : null, cash, loaded, share, setShare };
}
export type RentCheck = ReturnType<typeof useRentCheck>;

export function RentCheckCard({ rc, paired }: { rc: RentCheck; paired: boolean }) {
  const [open, setOpen] = useState(false);
  if (!rc.loaded) return null;
  if (!rc.budget)
    return (
      <p className="card p-4 text-sm text-stone-500" role="region" aria-label="Your rent check">
        💵 Add your paychecks under <Link href="/money?tab=bills" className="underline">Money → Bills</Link> to see what each place would leave you each month. Only you see it.
      </p>
    );
  const b = rc.budget;
  return (
    <section className="card space-y-2 p-4" aria-label="Your rent check">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">💵 Your rent check</h2>
        <button className="text-sm text-stone-500 underline" onClick={() => setOpen((o) => !o)}>
          {open ? "Hide" : "Details"}
        </button>
      </div>
      <p className="text-sm text-stone-500">
        From your bills and paychecks in Money. Only you see this{paired ? "; your person sees their own" : ""}.
      </p>
      <label className="flex flex-wrap items-center gap-2 text-sm">
        <span>Your share of rent</span>
        <input
          className="input tnum w-20! py-1.5!"
          inputMode="numeric"
          value={rc.share}
          onChange={(e) => rc.setShare(Math.min(100, Math.max(0, Number(e.target.value.replace(/\D/g, "")) || 0)))}
          aria-label="Your share of rent (percent)"
        />
        <span>%</span>
      </label>
      {open && (
        <dl className="tnum grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
          <dt className="text-stone-500">Paychecks a month</dt>
          <dd className="text-right">{dollars(b.income)}</dd>
          <dt className="text-stone-500">Other bills</dt>
          <dd className="text-right">−{dollars(b.bills)}</dd>
          {b.savings > 0 && (
            <>
              <dt className="text-stone-500">To savings</dt>
              <dd className="text-right">−{dollars(b.savings)}</dd>
            </>
          )}
          {b.rentNow > 0 && (
            <>
              <dt className="text-stone-500">Rent now (replaced)</dt>
              <dd className="text-right">{dollars(b.rentNow)}</dd>
            </>
          )}
          {rc.cash != null && (
            <>
              <dt className="text-stone-500">In checking</dt>
              <dd className="text-right">{dollars(rc.cash)}</dd>
            </>
          )}
        </dl>
      )}
    </section>
  );
}

const TONE = {
  ok: "text-emerald-700 dark:text-emerald-400",
  tight: "text-amber-700 dark:text-amber-400",
  short: "text-red-700 dark:text-red-400",
};

/** One line on a listing: your part, what it leaves you, and your share of move-in vs. what's in checking. */
export function AffordLine({ rc, l }: { rc: RentCheck; l: AptListing }) {
  const m = monthly(l);
  if (!rc.budget || m == null) return null;
  const x = afford(rc.budget, m, rc.share)!;
  const nowDiff = rc.budget.rentNow ? x.yours - rc.budget.rentNow : null;
  const mi = moveIn(l);
  const miYours = mi == null ? null : Math.round((mi * rc.share) / 100);
  return (
    <span className={`block text-sm ${TONE[x.level]}`} aria-label={`Rent check for ${l.name}`}>
      You: {dollars(x.yours)} ({x.pct}% of pay) ·{" "}
      {x.left < 0 ? `${dollars(-x.left)} short a month` : `leaves ${dollars(x.left)} a month`}
      {nowDiff != null && Math.abs(nowDiff) >= 1 && (
        <span className="text-stone-500"> · {nowDiff > 0 ? `${dollars(nowDiff)} more` : `${dollars(-nowDiff)} less`} than now</span>
      )}
      {miYours != null && rc.cash != null && miYours > rc.cash && <span className="text-red-700 dark:text-red-400"> · move-in {dollars(miYours)} is more than checking</span>}
    </span>
  );
}
