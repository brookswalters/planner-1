"use client";
import { useState } from "react";
import { dayLabel, money, payPeriods, shortDay, signed, type Row } from "@/lib/money";

/** Money → Paychecks: what each paycheck has to cover before the next one lands, and what's left. */
export function PaychecksTab({ rows, start, asOf, cushion }: { rows: Row[]; start: number; asOf: string; cushion: number }) {
  const [limit, setLimit] = useState(6);
  const all = payPeriods(start, asOf, rows, 60);
  const periods = all.slice(0, limit + (all[0] && !all[0].pay ? 1 : 0));
  const pays = periods.filter((p) => p.pay);
  const short = pays.filter((p) => p.left < 0);
  const belowCushion = periods.filter((p) => p.low.bal < cushion);
  if (!pays.length)
    return (
      <section aria-label="Paychecks" className="card space-y-1 p-4 text-sm text-stone-600 dark:text-stone-400">
        <p>No paychecks in the forecast yet.</p>
        <p>Add your paycheck under Bills (Money in, every 2 weeks or monthly), then Fill in month. Each paycheck shows here with the bills it covers.</p>
      </section>
    );
  return (
    <section aria-label="Paychecks" className="space-y-3">
      <p className="text-sm text-stone-600 dark:text-stone-400" role="status">
        {short.length === 0
          ? `Each of your next ${pays.length} paychecks covers the bills due before the one after it.`
          : `${short.length} of your next ${pays.length} paychecks ${short.length === 1 ? "doesn't" : "don't"} cover the bills due before the next one; the rest comes out of what's in checking.`}
        {belowCushion.length > 0 && ` Your balance dips below your ${money(cushion)} cushion in ${belowCushion.length === 1 ? "one stretch" : `${belowCushion.length} stretches`}.`}
      </p>
      <ol className="space-y-3">
        {periods.map((p) => {
          const label = p.pay ? `Paycheck · ${dayLabel(p.pay.on_date)}` : "Before your next paycheck";
          const thru = p.end ? `through ${shortDay(p.end)}` : "through the end of the forecast";
          const low = p.low.bal < cushion;
          return (
            <li key={p.start} className="card space-y-2 p-4" aria-label={label}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="font-semibold">{label}</h3>
                  <p className="text-sm text-stone-500">Covers what&apos;s due {thru}</p>
                </div>
                <span className="tnum shrink-0 font-semibold text-emerald-700 dark:text-emerald-400">
                  {p.pay ? signed(p.incoming) : <span className="text-sm font-normal text-stone-500">from checking</span>}
                </span>
              </div>
              {p.bills.length > 0 && (
                <ul className="divide-y divide-stone-100 text-sm dark:divide-stone-800">
                  {p.bills.map((b) => (
                    <li key={b.id} className="flex items-baseline gap-2 py-1">
                      <span className="w-14 shrink-0 text-stone-500">{shortDay(b.on_date)}</span>
                      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{b.name}</span>
                      <span className="tnum shrink-0">
                        {b.estimated && b.amount_high != null ? "≈ " : ""}
                        {signed(b.amount)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {p.savings > 0 && (
                <p className="flex justify-between text-sm text-blue-700 dark:text-blue-400">
                  <span>To savings</span>
                  <span className="tnum">−{money(p.savings)}</span>
                </p>
              )}
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-t border-stone-200 pt-2 dark:border-stone-800">
                {p.pay ? (
                  p.left >= 0 ? (
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">{money(p.left)} left over</span>
                  ) : (
                    <span className="font-semibold text-amber-700 dark:text-amber-400">{money(-p.left)} short, from what&apos;s in checking</span>
                  )
                ) : (
                  <span className="font-semibold">{money(p.out + p.savings)} due</span>
                )}
                <span className={`tnum text-sm ${low ? "font-semibold text-red-700 dark:text-red-400" : "text-stone-500"}`}>
                  Lowest {money(p.low.bal)} on {shortDay(p.low.date)}
                  {low ? `, below your ${money(cushion)} cushion` : ""}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
      {periods.length < all.length && (
        <button className="btn-outline" onClick={() => setLimit((l) => l + 6)}>
          Show more paychecks
        </button>
      )}
      <p className="text-xs text-stone-500">
        From your forecast: bills and card payments still to pay, landing on their due dates. Bills that vary use the end you plan for on
        Forecast. Fill in more months under Bills to see further ahead.
      </p>
    </section>
  );
}
