"use client";
// A year of picks at a glance. Sports page only.
import { useState } from "react";
import { pickYear, pickYears } from "@/lib/picks-year";
import { pickNet } from "@/lib/sports";
import { shortDay } from "@/lib/money";
import { H2, plusMinus, tone, usd } from "./parts";
import type { SportsApi } from "./useSports";

export function PicksYear({ api }: { api: SportsApi }) {
  const years = pickYears(api.picks);
  const [year, setYear] = useState(years[0] ?? Number(api.today.slice(0, 4)));
  const [open, setOpen] = useState(false);
  const y = pickYear(api.picks, year);
  if (!years.length) return null;
  const rows = (list: { name: string; count: number; won: number; lost: number; net: number }[]) => (
    <ul className="divide-y divide-stone-100 dark:divide-stone-800">
      {list.map((x) => (
        <li key={x.name} className="flex justify-between gap-2 py-1.5">
          <span className="min-w-0 truncate">
            {x.name}{" "}
            <span className="text-stone-500">
              {x.won}-{x.lost}
            </span>
          </span>
          <span className={`tnum shrink-0 ${tone(x.net)}`}>{plusMinus(x.net)}</span>
        </li>
      ))}
    </ul>
  );
  const max = y ? Math.max(1, ...y.months.map((m) => Math.abs(m.net))) : 1;

  return (
    <section className="card space-y-3 p-4" aria-label="Year in picks">
      <div className="flex items-center justify-between gap-2">
        <button type="button" className="text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
          <H2>Your year</H2>
          {y && !open && (
            <span className="text-sm">
              {year}: {y.stats.won}-{y.stats.lost} · <span className={tone(y.stats.net)}>{plusMinus(y.stats.net)}</span>
            </span>
          )}
        </button>
        <div className="flex items-center gap-2">
          {years.length > 1 && (
            <select className="input w-auto!" value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Picks year">
              {years.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          )}
          <button type="button" className="btn-ghost text-sm" onClick={() => setOpen(!open)}>
            {open ? "Less" : "See it"}
          </button>
        </div>
      </div>
      {open && !y && <p className="text-sm text-stone-500">Nothing settled in {year} yet.</p>}
      {open && y && (
        <div className="space-y-4 text-sm">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className={`tnum text-3xl font-bold ${tone(y.stats.net)}`}>{plusMinus(y.stats.net)}</p>
              <p className="text-stone-500">
                {y.stats.won}-{y.stats.lost}
                {y.stats.push ? `-${y.stats.push}` : ""}
                {y.stats.winRate != null ? ` · ${y.stats.winRate}% won` : ""}
                {y.stats.roi != null ? ` · ${y.stats.roi > 0 ? "+" : y.stats.roi < 0 ? "−" : ""}${Math.abs(y.stats.roi)}% on your cash` : ""}
              </p>
            </div>
            <p className="text-stone-500 sm:text-right">
              {usd(y.stats.staked)} of your cash in
              {y.avgStake != null && <span className="block">about {usd(Math.round(y.avgStake))} a pick</span>}
              {y.prevNet != null && (
                <span className="block">
                  {year - 1}: <span className={tone(y.prevNet)}>{plusMinus(y.prevNet)}</span>
                </span>
              )}
            </p>
          </div>

          <div aria-label={`Net by month: ${y.months.filter((m) => m.count).map((m) => `${m.label} ${plusMinus(m.net)}`).join(", ")}`} role="img">
            <div className="flex h-24 items-stretch gap-1">
              {y.months.map((m) => (
                <div key={m.label} className="flex min-w-0 flex-1 flex-col" title={`${m.label}: ${m.count ? plusMinus(m.net) : "none"}`}>
                  <div className="flex flex-1 items-end">{m.net > 0 && <div className="w-full rounded-t bg-emerald-500" style={{ height: `${(m.net / max) * 100}%` }} />}</div>
                  <div className="h-px bg-stone-300 dark:bg-stone-700" />
                  <div className="flex flex-1 items-start">{m.net < 0 && <div className="w-full rounded-b bg-red-400" style={{ height: `${(-m.net / max) * 100}%` }} />}</div>
                </div>
              ))}
            </div>
            <div className="mt-1 flex gap-1 text-center text-[10px] text-stone-500" aria-hidden>
              {y.months.map((m) => (
                <span key={m.label} className="min-w-0 flex-1">
                  {m.label[0]}
                </span>
              ))}
            </div>
          </div>

          <ul className="divide-y divide-stone-100 dark:divide-stone-800">
            {y.bestMonth && (
              <li className="flex justify-between gap-2 py-1.5">
                <span>Best month</span>
                <span>
                  {y.bestMonth.label} <span className={tone(y.bestMonth.net)}>{plusMinus(y.bestMonth.net)}</span>
                </span>
              </li>
            )}
            {y.worstMonth && (
              <li className="flex justify-between gap-2 py-1.5">
                <span>Worst month</span>
                <span>
                  {y.worstMonth.label} <span className={tone(y.worstMonth.net)}>{plusMinus(y.worstMonth.net)}</span>
                </span>
              </li>
            )}
            {y.bestHit && (
              <li className="flex justify-between gap-2 py-1.5">
                <span className="min-w-0 truncate">
                  Biggest hit: {y.bestHit.pick} <span className="text-stone-500">({shortDay(y.bestHit.placed_on)})</span>
                </span>
                <span className={`shrink-0 ${tone(pickNet(y.bestHit))}`}>{plusMinus(pickNet(y.bestHit))}</span>
              </li>
            )}
            {y.worstMiss && (
              <li className="flex justify-between gap-2 py-1.5">
                <span className="min-w-0 truncate">
                  Biggest miss: {y.worstMiss.pick} <span className="text-stone-500">({shortDay(y.worstMiss.placed_on)})</span>
                </span>
                <span className={`shrink-0 ${tone(pickNet(y.worstMiss))}`}>{plusMinus(pickNet(y.worstMiss))}</span>
              </li>
            )}
            {(y.winStreak > 1 || y.loseStreak > 1) && (
              <li className="flex justify-between gap-2 py-1.5">
                <span>Longest runs</span>
                <span>
                  {y.winStreak} won in a row · {y.loseStreak} lost in a row
                </span>
              </li>
            )}
          </ul>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="font-medium">By sport</p>
              {rows(y.bySport)}
            </div>
            <div>
              <p className="font-medium">By kind</p>
              {rows(y.byKind)}
            </div>
            {y.byOdds.length > 0 && (
              <div>
                <p className="font-medium">By odds (your cash)</p>
                {rows(y.byOdds)}
              </div>
            )}
            {y.byApp.length > 0 && (
              <div>
                <p className="font-medium">By app</p>
                {rows(y.byApp)}
              </div>
            )}
            {(y.stats.bonus.count > 0 || y.stats.live.count > 0) && (
              <div>
                <p className="font-medium">Cash, bonus & live</p>
                <ul className="divide-y divide-stone-100 dark:divide-stone-800">
                  <li className="flex justify-between gap-2 py-1.5">
                    <span>
                      Your cash <span className="text-stone-500">{y.stats.cash.won}-{y.stats.cash.lost}</span>
                    </span>
                    <span className={`tnum ${tone(y.stats.cash.net)}`}>{plusMinus(y.stats.cash.net)}</span>
                  </li>
                  {y.stats.bonus.count > 0 && (
                    <li className="flex justify-between gap-2 py-1.5">
                      <span>
                        Bonus <span className="text-stone-500">{y.stats.bonus.won}-{y.stats.bonus.lost}</span>
                      </span>
                      <span className={`tnum ${tone(y.stats.bonus.net)}`}>{plusMinus(y.stats.bonus.net)}</span>
                    </li>
                  )}
                  {y.stats.live.count > 0 && (
                    <li className="flex justify-between gap-2 py-1.5">
                      <span>
                        Live <span className="text-stone-500">{y.stats.live.won}-{y.stats.live.lost}</span>
                      </span>
                      <span className={`tnum ${tone(y.stats.live.net)}`}>{plusMinus(y.stats.live.net)}</span>
                    </li>
                  )}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
