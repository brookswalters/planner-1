"use client";
// What's in each app: a total across them, one card per app, and a breakdown for the app you tap.
// Picks page only; owner-only; never sent to Claude.
import { useState } from "react";
import { Sheet } from "@/components/Sheet";
import { balanceSeries, sameBook, sizesFrom, totalInBooks, type BookView } from "@/lib/books";
import { prettyDateYear } from "@/lib/time";
import { Err, moneyOrNull, plusMinus, tone, usd } from "./parts";
import type { SportsApi } from "./useSports";

const PCTS = [1, 2, 3] as const;

export function Books({ api, views, book, onPick }: { api: SportsApi; views: BookView[]; book: string | null; onPick: (b: string | null) => void }) {
  const [adding, setAdding] = useState<string | null>(null);
  if (!api.booksReady) return null;
  const total = totalInBooks(views);
  const sheet = adding != null && <BalanceSheet api={api} views={views} book={adding} onClose={() => setAdding(null)} />;

  if (book) {
    const v = views.find((x) => sameBook(x.book, book));
    return (
      <>
        <BookDetail api={api} v={v ?? { book, balance: null, asOf: null, change: null, open: 0, out: 0, sinceUpdate: 0, count: 0 }} onBack={() => onPick(null)} onUpdate={() => setAdding(book)} />
        {sheet}
      </>
    );
  }

  if (!views.length)
    return (
      <>
        <section className="card space-y-2 p-4" aria-label="In the books">
          <h2 className="font-semibold">What&apos;s in your apps?</h2>
          <p className="text-sm text-stone-500">Add the balance in each app to see the total, then tap an app to break it down.</p>
          <button type="button" className="btn-outline" onClick={() => setAdding("")}>
            + Add a balance
          </button>
        </section>
        {sheet}
      </>
    );

  const series = balanceSeries(api.balances);
  return (
    <section className="space-y-3" aria-label="In the books">
      <div className="card p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-stone-500">In the books</p>
            <p className="tnum text-3xl font-bold tracking-tight">{total != null ? usd(total) : "—"}</p>
            {series.length > 1 && (
              <p className={`tnum text-sm ${tone(series[series.length - 1].value - series[0].value)}`}>
                {plusMinus(Math.round((series[series.length - 1].value - series[0].value) * 100) / 100)}{" "}
                <span className="text-stone-500">since {prettyDateYear(series[0].date, api.today)}</span>
              </p>
            )}
          </div>
          <button type="button" className="btn-outline min-h-9 px-3 text-sm" onClick={() => setAdding("")}>
            Update a balance
          </button>
        </div>
        {series.length > 1 && <Line points={series} label="Total in the books over time" />}
      </div>
      <ul className="grid grid-cols-2 gap-2" aria-label="Apps">
        {views.map((v) => (
          <li key={v.book}>
            <button type="button" className="card block h-full w-full p-3 text-left hover:border-stone-400" onClick={() => onPick(v.book)} aria-label={`Open ${v.book}`}>
              <span className="block truncate text-sm font-medium text-stone-500">{v.book}</span>
              <span className="tnum block text-xl font-semibold">{v.balance != null ? usd(v.balance) : "—"}</span>
              <span className="block truncate text-xs text-stone-500">
                {v.change != null && v.change !== 0 ? <span className={tone(v.change)}>{plusMinus(v.change)} · </span> : null}
                {v.asOf ? prettyDateYear(v.asOf, api.today) : "no balance yet"}
              </span>
              {v.open > 0 && (
                <span className="block text-xs text-stone-500">
                  {v.open} open{v.out ? ` · ${usd(v.out)} out` : ""}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
      {sheet}
    </section>
  );
}

function BookDetail({ api, v, onBack, onUpdate }: { api: SportsApi; v: BookView; onBack: () => void; onUpdate: () => void }) {
  const [pct, setPct] = useState<number>(2);
  const [err, setErr] = useState<string | null>(null);
  const series = balanceSeries(api.balances, v.book);
  const rows = api.balances.filter((b) => sameBook(b.book, v.book));
  const size = v.balance != null && v.balance > 0 ? sizesFrom(v.balance, pct) : null;
  const del = async (id: string) => setErr(await api.run((sb) => sb.from("sports_balances").delete().eq("id", id)));
  return (
    <section className="card space-y-3 p-4" aria-label={`${v.book} breakdown`}>
      <button type="button" className="text-sm text-stone-500 hover:underline" onClick={onBack}>
        ‹ All apps
      </button>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold">{v.book}</h2>
          <p className="tnum text-3xl font-bold tracking-tight">{v.balance != null ? usd(v.balance) : "—"}</p>
          <p className="text-sm text-stone-500">
            {v.change != null && v.change !== 0 && <span className={tone(v.change)}>{plusMinus(v.change)} since the update before · </span>}
            {v.asOf ? `as of ${prettyDateYear(v.asOf, api.today)}` : "No balance logged yet"}
          </p>
          {v.sinceUpdate !== 0 && (
            <p className="text-sm text-stone-500">
              Picks settled since then: <span className={`tnum font-medium ${tone(v.sinceUpdate)}`}>{plusMinus(v.sinceUpdate)}</span>
            </p>
          )}
        </div>
        <button type="button" className="btn-outline min-h-9 shrink-0 px-3 text-sm" onClick={onUpdate}>
          Update balance
        </button>
      </div>
      {series.length > 1 && <Line points={series} label={`${v.book} balance over time`} />}

      {size && (
        <div className="space-y-2 rounded-xl bg-stone-50 p-3 dark:bg-stone-800/60" aria-label="Bet sizes">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium">Bet sizes here</p>
            <div className="flex rounded-lg bg-stone-200/70 p-0.5 text-xs dark:bg-stone-900" role="radiogroup" aria-label="Unit size">
              {PCTS.map((p) => (
                <button
                  key={p}
                  type="button"
                  role="radio"
                  aria-checked={pct === p}
                  onClick={() => setPct(p)}
                  className={`min-h-7 rounded-md px-2.5 font-medium ${pct === p ? "bg-white shadow-sm dark:bg-stone-700" : "text-stone-500"}`}
                >
                  {p}%
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            {size.sizes.map((d, i) => (
              <div key={i} className="rounded-lg bg-white py-2 dark:bg-stone-900">
                <p className="text-[11px] uppercase tracking-wide text-stone-500">
                  {i + 1} unit{i ? "s" : ""}
                </p>
                <p className="tnum text-lg font-semibold">{usd(d)}</p>
              </div>
            ))}
          </div>
          <p className="text-xs text-stone-500">
            1 unit = {pct}% of this balance. {pct === 1 ? "The careful choice." : pct === 2 ? "A middle ground." : "Aggressive: a cold week hurts."}
          </p>
        </div>
      )}

      {rows.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-stone-500">Balance history ({rows.length})</summary>
          <ul className="mt-1 divide-y divide-stone-100 dark:divide-stone-800">
            {rows.map((b, i) => {
              const prev = rows[i + 1];
              return (
                <li key={b.id} className="flex items-center justify-between gap-2 py-1.5">
                  <span>{prettyDateYear(b.as_of, api.today)}</span>
                  <span className="flex items-center gap-3">
                    {prev && <span className={`tnum text-xs ${tone(b.balance - prev.balance)}`}>{plusMinus(Math.round((b.balance - prev.balance) * 100) / 100)}</span>}
                    <span className="tnum font-medium">{usd(b.balance)}</span>
                    <button type="button" className="btn-ghost min-h-8 px-2 text-stone-400" onClick={() => void del(b.id)} aria-label={`Delete the ${b.as_of} balance`}>
                      ×
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        </details>
      )}
      <Err msg={err} />
    </section>
  );
}

function BalanceSheet({ api, views, book, onClose }: { api: SportsApi; views: BookView[]; book: string; onClose: () => void }) {
  const [name, setName] = useState(book);
  const [amt, setAmt] = useState(() => {
    const b = views.find((v) => sameBook(v.book, book))?.balance;
    return b != null ? String(b) : "";
  });
  const [day, setDay] = useState(api.today);
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    const balance = moneyOrNull(amt);
    const b = views.find((v) => sameBook(v.book, name))?.book ?? name.trim();
    if (!b) return setErr("Which app?");
    if (balance == null || balance < 0) return setErr("Type the balance, like 250.");
    const e = await api.run((sb) => sb.from("sports_balances").insert({ user_id: api.userId, book: b.slice(0, 40), balance, as_of: day || api.today }));
    if (e) return setErr(e);
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={book ? `Update ${book}` : "Update a balance"}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {!book && (
          <label className="block text-sm">
            <span className="mb-1 block font-medium">App</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} list="book-names" maxLength={40} autoFocus />
            <datalist id="book-names">
              {views.map((v) => (
                <option key={v.book} value={v.book} />
              ))}
            </datalist>
          </label>
        )}
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm">
            <span className="mb-1 block font-medium">Balance</span>
            <input className="input" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} placeholder="$" autoFocus={!!book} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">As of</span>
            <input className="input" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
          </label>
        </div>
        <p className="text-xs text-stone-500">The whole balance the app shows, bonus funds included.</p>
        <Err msg={err} />
        <div className="flex justify-end">
          <button className="btn-primary">Save</button>
        </div>
      </form>
    </Sheet>
  );
}

/** One series over time: thin line, a dot per update with its value on hover, first and last values labeled. */
function Line({ points, label }: { points: { date: string; value: number }[]; label: string }) {
  const W = 320;
  const H = 72;
  const P = 6;
  const vals = points.map((p) => p.value);
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  if (lo === hi) {
    lo -= 1;
    hi += 1;
  }
  const x = (i: number) => P + (i * (W - 2 * P)) / Math.max(1, points.length - 1);
  const y = (v: number) => H - P - ((v - lo) / (hi - lo)) * (H - 2 * P);
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const up = vals[vals.length - 1] >= vals[0];
  return (
    <figure className="mt-3">
      <svg viewBox={`0 0 ${W} ${H}`} className={`h-20 w-full ${up ? "text-emerald-600" : "text-red-600"}`} role="img" aria-label={label}>
        <path d={d} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        {points.map((p, i) => (
          <g key={p.date}>
            <circle cx={x(i)} cy={y(p.value)} r={8} fill="transparent">
              <title>{`${p.date}: ${usd(p.value)}`}</title>
            </circle>
            <circle cx={x(i)} cy={y(p.value)} r={2.5} fill="currentColor" className="pointer-events-none" />
          </g>
        ))}
      </svg>
      <figcaption className="tnum flex justify-between text-xs text-stone-500">
        <span>{usd(vals[0])}</span>
        <span>{usd(vals[vals.length - 1])}</span>
      </figcaption>
    </figure>
  );
}
