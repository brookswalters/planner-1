"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { addMonths, money, monthLabel, monthOf, shortDay, type Entry } from "@/lib/money";
import { billsCheck, wrapMonth, wrapUp } from "@/lib/money-wrapup";
import { taxYear } from "@/lib/tax-pack";
import type { MoneyApi } from "./useMoney";

const pct = (a: number, b: number) => (b > 0 ? Math.round(((a - b) / b) * 100) : null);

function Change({ now, then, label }: { now: number; then: number | null; label: string }) {
  if (then == null || then <= 0) return null;
  const p = pct(now, then)!;
  const word = p === 0 ? "the same as" : p > 0 ? `${p}% more than` : `${-p}% less than`;
  return (
    <li>
      {word} {label} ({money(then)})
    </li>
  );
}

/** Last month at a glance. Worked out on this device; nothing here goes to Claude. */
const monthName = (ym: string) => monthLabel(ym).split(" ")[0];

/** How the month's bills went (on time, late, missed) and what's due the month after. Works without any bank import. */
function BillsCheck({ api, ym, today }: { api: MoneyApi; ym: string; today: string }) {
  const [rows, setRows] = useState<Entry[] | null>(null);
  useEffect(() => {
    let live = true;
    const from = `${ym}-01`;
    const to = `${addMonths(ym, 2)}-01`;
    void supabaseBrowser()
      .from("money_entries")
      .select("*")
      .in("kind", ["bill", "card"])
      .gte("on_date", from)
      .lt("on_date", to)
      .order("on_date")
      .then(({ data }) => {
        if (live) setRows(((data ?? []) as Entry[]).map((e) => ({ ...e, amount: Number(e.amount) })));
      });
    return () => {
      live = false;
    };
    // api.entries: re-read after a payment is marked elsewhere
  }, [ym, api.entries]);
  const b = useMemo(() => (rows ? billsCheck(rows, api.recurring, ym, today) : null), [rows, api.recurring, ym, today]);
  if (!b || (!b.count && !b.next.length)) return null;
  const range = (lo: number, hi: number) => (lo === hi ? money(hi) : `${money(lo)}–${money(hi)}`);
  const allGood = b.count > 0 && !b.late.length && !b.missed.length;
  return (
    <div role="region" className="card space-y-3 p-4" aria-label="Bills check">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="font-semibold">Bills</h3>
        {b.count > 0 && (
          <p className="text-sm text-stone-500">
            <span className={`tnum font-semibold ${allGood ? "text-emerald-700 dark:text-emerald-400" : "text-stone-800 dark:text-stone-200"}`}>
              {b.onTime} of {b.count}
            </span>{" "}
            paid on time
          </p>
        )}
      </div>
      {allGood && !b.coming.length && <p className="text-sm text-emerald-700 dark:text-emerald-400">Every bill paid on time. {money(b.paidTotal)} in all.</p>}
      {b.missed.length > 0 && (
        <div className="rounded-lg bg-red-50 p-3 text-sm dark:bg-red-950/40" aria-label="Not marked paid">
          <p className="font-medium text-red-800 dark:text-red-300">Due and not marked paid</p>
          <ul className="mt-1 space-y-0.5">
            {b.missed.map((l) => (
              <li key={l.name + l.due} className="flex justify-between gap-2">
                <span>
                  {l.name} <span className="text-stone-500">· due {shortDay(l.due)}</span>
                </span>
                <span className="tnum">{money(l.amount)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-stone-500">Paid it already? Tick it on Forecast so it counts.</p>
        </div>
      )}
      {b.late.length > 0 && (
        <ul className="space-y-0.5 text-sm" aria-label="Paid late">
          {b.late.map((l) => (
            <li key={l.name + l.due} className="flex justify-between gap-2">
              <span>
                {l.name} <span className="text-amber-700 dark:text-amber-400">· ticked paid {l.daysLate} day{l.daysLate === 1 ? "" : "s"} after it was due</span>
              </span>
              <span className="tnum text-stone-500">{money(l.amount)}</span>
            </li>
          ))}
        </ul>
      )}
      {b.coming.length > 0 && (
        <p className="text-sm text-stone-500">
          Still to pay in {monthName(ym)}: {b.coming.map((l) => `${l.name} (${shortDay(l.due)})`).join(", ")}
        </p>
      )}
      {b.next.length > 0 && (
        <details className="text-sm" open={ym !== monthOf(today)}>
          <summary className="cursor-pointer">
            <span className="font-medium">Due in {monthName(b.nextMonth)}</span>{" "}
            <span className="tnum text-stone-500">
              · {b.next.length} bill{b.next.length === 1 ? "" : "s"}, {range(b.nextLow, b.nextHigh)}
            </span>
          </summary>
          <ul className="mt-2 divide-y divide-stone-100 dark:divide-stone-800">
            {b.next.map((x) => (
              <li key={x.name + x.due} className="flex items-center justify-between gap-2 py-1.5">
                <span className="min-w-0 truncate">
                  <span className="tnum inline-block w-14 text-stone-500">{shortDay(x.due)}</span>
                  {x.name}
                  {x.autopay && <span className="ml-1.5 rounded bg-stone-100 px-1.5 py-0.5 text-[11px] text-stone-500 dark:bg-stone-800">autopay</span>}
                </span>
                <span className="tnum shrink-0">{range(x.low, x.high)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

export function WrapUpTab({ api, today }: { api: MoneyApi; today: string }) {
  const [ym, setYm] = useState(() => wrapMonth(today));
  const w = useMemo(
    () => wrapUp({ txns: api.txns, budgets: api.budgets, recurring: api.recurring, goals: api.goals, merchants: api.merchants }, ym, today),
    [api.txns, api.budgets, api.recurring, api.goals, api.merchants, ym, today],
  );
  const oldest = api.txns.reduce<string | null>((m, t) => (!m || t.posted_on < m ? t.posted_on : m), null);
  const canBack = !!oldest && addMonths(ym, -1) >= monthOf(oldest);
  const canNext = ym < monthOf(today);
  const title = monthLabel(ym);

  return (
    <section className="space-y-4" aria-label="Wrap-up">
      <div className="flex items-center justify-between gap-2">
        <button className="btn-ghost min-h-10 px-3" onClick={() => setYm(addMonths(ym, -1))} disabled={!canBack} aria-label="Previous month">
          ‹
        </button>
        <h2 className="text-lg font-semibold">{title} wrap-up</h2>
        <button className="btn-ghost min-h-10 px-3" onClick={() => setYm(addMonths(ym, 1))} disabled={!canNext} aria-label="Next month">
          ›
        </button>
      </div>

      <BillsCheck api={api} ym={ym} today={today} />

      {w.empty ? (
        <p className="card p-4 text-sm text-stone-500">No transactions in {title}. Import a Rocket Money CSV from Spending to fill it in.</p>
      ) : (
        <>
          {!w.complete && (
            <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200" role="status">
              {ym === monthOf(today) ? "This month isn't over yet, so these are the numbers so far." : `Your transactions stop at ${shortDay(w.latest!)}, so ${title} may not be all in. Import a newer CSV to finish it.`}
            </p>
          )}

          <div role="region" className="card p-4" aria-label="Spent and earned">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div>
                <div className="text-xs text-stone-500">Spent</div>
                <div className="tnum text-xl font-semibold">{money(w.spent)}</div>
              </div>
              <div>
                <div className="text-xs text-stone-500">Came in</div>
                <div className="tnum text-xl font-semibold">{money(w.income)}</div>
              </div>
              <div>
                <div className="text-xs text-stone-500">{w.net >= 0 ? "Kept" : "Short"}</div>
                <div className={`tnum text-xl font-semibold ${w.net >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}>{money(Math.abs(w.net))}</div>
              </div>
            </div>
            <ul className="mt-3 space-y-0.5 text-sm text-stone-600 dark:text-stone-400">
              <Change now={w.spent} then={w.prevSpent} label={`${monthLabel(addMonths(ym, -1))}`} />
              <Change now={w.spent} then={w.avg3} label="your 3-month average" />
            </ul>
          </div>

          <div role="region" className="card p-4" aria-label="Budgets">
            <h3 className="mb-2 font-semibold">Budgets</h3>
            {w.budgetCount === 0 ? (
              <p className="text-sm text-stone-500">No budgets yet. Add some on Spending.</p>
            ) : w.over.length === 0 ? (
              <p className="text-sm">
                All {w.budgetCount} budgets stayed on track: {money(w.budgeted.spent)} of {money(w.budgeted.budget)}.
              </p>
            ) : (
              <>
                <p className="mb-2 text-sm">
                  {w.over.length} of {w.budgetCount} went over.
                </p>
                <ul className="divide-y divide-stone-200 text-sm dark:divide-stone-800">
                  {w.over.map((b) => (
                    <li key={b.category} className="flex justify-between gap-2 py-1.5">
                      <span>{b.category}</span>
                      <span className="tnum">
                        {money(b.spent)} of {money(b.budget)} <span className="text-red-700 dark:text-red-400">(+{money(b.over)})</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>

          {w.top.length > 0 && (
            <div role="region" className="card p-4" aria-label="Top categories">
              <h3 className="mb-2 font-semibold">Where it went</h3>
              <ul className="divide-y divide-stone-200 text-sm dark:divide-stone-800">
                {w.top.map((c) => {
                  const p = pct(c.spent, c.prev);
                  return (
                    <li key={c.category} className="flex justify-between gap-2 py-1.5">
                      <span>{c.category}</span>
                      <span className="tnum">
                        {money(c.spent)}
                        {p != null && p !== 0 && <span className="ml-1 text-xs text-stone-500">{p > 0 ? `↑${p}%` : `↓${-p}%`}</span>}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {w.biggest.length > 0 && (
            <div role="region" className="card p-4" aria-label="Biggest charges">
              <h3 className="mb-2 font-semibold">Biggest charges</h3>
              <ul className="divide-y divide-stone-200 text-sm dark:divide-stone-800">
                {w.biggest.map((t, i) => (
                  <li key={t.id ?? i} className="flex items-center gap-3 py-1.5">
                    <span className="w-14 shrink-0 text-stone-500">{shortDay(t.posted_on)}</span>
                    <span className="min-w-0 flex-1 truncate">{t.description}</span>
                    <span className="tnum shrink-0">{money(-t.amount)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {(w.newSubs.length > 0 || w.priceUps.length > 0) && (
            <div role="region" className="card p-4" aria-label="Subscription changes">
              <h3 className="mb-2 font-semibold">Subscriptions</h3>
              <ul className="space-y-1 text-sm">
                {w.newSubs.map((s) => (
                  <li key={`n-${s.key}`}>
                    New: {s.name} at {money(s.amount)} {s.cadence === "yearly" ? "a year" : "a month"}
                  </li>
                ))}
                {w.priceUps.map((c, i) => (
                  <li key={`p-${i}`}>
                    {c.name} went from {money(c.from)} to {money(c.to)}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      {w.yearly.monthly > 0 && (
        <div role="region" className="card p-4 text-sm" aria-label="Yearly set-aside">
          <h3 className="mb-1 font-semibold">Yearly bills</h3>
          <p>Set aside {money(w.yearly.monthly)} a month to cover them.</p>
          {w.yearly.next && (
            <p className="text-stone-600 dark:text-stone-400">
              Next: {w.yearly.next.bill.name}, {money(w.yearly.next.amount)} on {shortDay(w.yearly.next.next)}.
            </p>
          )}
          {w.yearly.goal && (
            <p className="text-stone-600 dark:text-stone-400">
              Saved so far: {money(w.yearly.goal.saved)}
              {w.yearly.goal.target ? ` of ${money(w.yearly.goal.target)}` : ""}.
            </p>
          )}
        </div>
      )}
      <Link href="/money/taxes" className="card flex items-center justify-between gap-2 p-4 hover:bg-stone-50 dark:hover:bg-stone-900">
        <span>
          <span className="block font-semibold">🧾 Tax pack for {taxYear(today)}</span>
          <span className="block text-sm text-stone-500">Income, possible deductions, forms to gather, and a CSV to hand over.</span>
        </span>
        <span aria-hidden>›</span>
      </Link>
    </section>
  );
}
