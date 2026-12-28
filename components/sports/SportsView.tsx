"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { seasonTotals, sportsMoney } from "@/lib/sports";
import { shortDay } from "@/lib/money";
import { ContestsTab } from "./Contests";
import { FantasyTab } from "./Fantasy";
import { H2, plusMinus, tone, usd } from "./parts";
import { useSports, type SportsApi } from "./useSports";

const TABS = [
  { id: "fantasy", label: "Fantasy" },
  { id: "contests", label: "Contests" },
  { id: "season", label: "Season" },
] as const;
type Tab = (typeof TABS)[number]["id"];

export function SportsView() {
  const api = useSports();
  const [tab, setTab] = useState<Tab>("fantasy");
  const router = useRouter();
  // ?tab=season opens that tab; picks moved to their own page.
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    if (t === "picks") return router.replace("/sports/picks");
    const id = setTimeout(() => {
      if (TABS.some((x) => x.id === t)) setTab(t as Tab);
    }, 0);
    return () => clearTimeout(id);
  }, [router]);

  if (!api.loaded) return <p className="text-stone-500">Loading…</p>;
  if (!api.ready)
    return (
      <div className="mx-auto max-w-xl space-y-3">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Sports</h1>
        <p className="card p-4 text-stone-600 dark:text-stone-400">
          Sports needs one database update: run <code>supabase/migrations/20270131000000_sports.sql</code> in the Supabase SQL editor, then reload.
        </p>
      </div>
    );

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Sports</h1>
      <nav className="-mx-1 flex gap-1 overflow-x-auto px-1" role="tablist" aria-label="Sports sections">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-medium ${tab === t.id ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "text-stone-500"}`}
          >
            {t.label}
          </button>
        ))}
        <Link href="/sports/picks" className="flex min-h-10 shrink-0 items-center rounded-full px-4 text-sm font-medium text-stone-500">
          Picks ›
        </Link>
      </nav>
      {tab === "fantasy" && <FantasyTab api={api} />}
      {tab === "contests" && <ContestsTab api={api} />}
      {tab === "season" && <SeasonTab api={api} />}
    </div>
  );
}

function SeasonTab({ api }: { api: SportsApi }) {
  const thisYear = Number(api.today.slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const t = seasonTotals(year, api.leagues, api.contests, api.picks);
  const m = sportsMoney(api.charges, `${year}-01-01`, `${year}-12-31`);
  const recent = api.charges.filter((c) => c.posted_on.startsWith(String(year))).sort((a, b) => b.posted_on.localeCompare(a.posted_on));
  const [all, setAll] = useState(false);
  const line = (label: string, fees: number, won: number) => (
    <li className="flex items-baseline justify-between gap-2 py-2">
      <span>
        {label}
        <span className="block text-sm text-stone-500">
          {usd(fees)} in · {usd(won)} won
        </span>
      </span>
      <span className={`tnum font-medium ${tone(won - fees)}`}>{plusMinus(Math.round((won - fees) * 100) / 100)}</span>
    </li>
  );
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <H2>{year}</H2>
        <select className="input w-auto!" value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Year">
          {[thisYear, thisYear - 1, thisYear - 2].map((y) => (
            <option key={y}>{y}</option>
          ))}
        </select>
      </div>
      <section className="card p-4" aria-label="Season totals">
        <ul className="divide-y divide-stone-100 dark:divide-stone-800">
          {line("Fantasy", t.fantasy.fees, t.fantasy.won)}
          {line("Contests & pools", t.pools.fees, t.pools.won)}
          <li className="flex items-baseline justify-between gap-2 py-2">
            <span>
              Picks
              <span className="block text-sm text-stone-500">
                {t.picks.won}-{t.picks.lost}
                {t.picks.push ? `-${t.picks.push}` : ""} on {usd(t.picks.staked)}
              </span>
            </span>
            <span className={`tnum font-medium ${tone(t.picks.net)}`}>{plusMinus(t.picks.net)}</span>
          </li>
          <li className="flex items-baseline justify-between gap-2 pt-3 text-lg font-semibold">
            <span>Overall</span>
            <span className={`tnum ${tone(t.total)}`}>{plusMinus(t.total)}</span>
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <H2>From Money</H2>
        {m.count ? (
          <div className="card space-y-2 p-4" aria-label="From Money">
            <p className="text-sm">
              {usd(m.out)} deposited · {usd(m.back)} withdrawn · <span className={`font-medium ${tone(m.net)}`}>{plusMinus(m.net)}</span>
            </p>
            <p className="text-xs text-stone-500">Charges at sportsbooks and fantasy sites in your imported transactions. Compare with your picks to see what&apos;s still sitting in an app.</p>
            <ul className="divide-y divide-stone-100 text-sm dark:divide-stone-800">
              {recent.slice(0, all ? 100 : 5).map((c) => (
                <li key={c.id ?? `${c.posted_on}${c.description}${c.amount}`} className="flex justify-between gap-2 py-1.5">
                  <span className="min-w-0 truncate">
                    {shortDay(c.posted_on)} · {c.description}
                  </span>
                  <span className={`tnum shrink-0 ${tone(c.amount)}`}>{plusMinus(c.amount)}</span>
                </li>
              ))}
            </ul>
            {recent.length > 5 && !all && (
              <button type="button" className="btn-ghost text-sm" onClick={() => setAll(true)}>
                Show all {recent.length}
              </button>
            )}
          </div>
        ) : (
          <p className="card p-4 text-sm text-stone-500">No sportsbook or fantasy site charges in Money for {year}.</p>
        )}
      </section>
    </div>
  );
}
