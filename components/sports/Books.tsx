"use client";
// What's in each sportsbook: a total across them, one card per book, and a breakdown for the book you tap.
// Picks page only; owner-only; never sent to Claude.
import { useState } from "react";
import { Sheet } from "@/components/Sheet";
import { balanceSeries, bookKey, bookTimeline, DAYS, movedBetween, safeUrl, sameBook, sizesFrom, tabStatus, tabTotals, totalInBooks, type BalanceRow, type BookView, type MoveRow, type TabStatus } from "@/lib/books";
import { rolloverView, type LoggedPick } from "@/lib/rollover";
import { prettyDateYear } from "@/lib/time";
import { Err, moneyOrNull, plusMinus, tone, usd } from "./parts";
import { activeRollover, RolloverSheet } from "./Rollover";
import type { SportsApi } from "./useSports";

const PCTS = [1, 2, 3] as const;
const r2 = (n: number) => Math.round(n * 100) / 100;
const blank = (book: string): BookView => ({ book, balance: null, asOf: null, change: null, moved: 0, result: null, bonus: null, deposited: 0, withdrawn: 0, url: null, hidden: false, tab: false, settleDow: null, settleAt: null, freePlayPct: null, creditLimit: null, freePlay: null, open: 0, out: 0, sinceUpdate: 0, count: 0 });

type Edit =
  | { kind: "balance"; book: string; row?: BalanceRow }
  | { kind: "move"; book: string; move: "deposit" | "withdraw"; row?: MoveRow; amount?: number }
  | { kind: "book"; v: BookView };

const DAY_SHORT = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short" });

/** What happens on a tab's square-up day, in a few words. */
export function tabLine(t: TabStatus) {
  const when = t.isToday ? "Today" : DAY_SHORT(t.day);
  if (t.action === "pay") return `${when}: pay in ${usd(t.amount)}`;
  if (t.action === "collect") return `${when}: they pay you ${usd(t.amount)}`;
  return t.amount ? `Under ${usd(t.threshold)}: carries over` : "All square";
}

/** "Open ↗" for a book's saved link: a new tab, never sending where you came from. */
function OpenLink({ url, book, className = "" }: { url: string | null; book: string; className?: string }) {
  if (!url) return null;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className={`btn-ghost min-h-9 px-2 text-sm ${className}`} aria-label={`Open ${book} site`}>
      Open ↗
    </a>
  );
}

export function Books({ api, views, book, onPick }: { api: SportsApi; views: BookView[]; book: string | null; onPick: (b: string | null) => void }) {
  const [edit, setEdit] = useState<Edit | null>(null);
  const [showHidden, setShowHidden] = useState(false);
  if (!api.booksReady) return null;
  const shown = views.filter((v) => showHidden || !v.hidden);
  const hiddenCount = views.length - views.filter((v) => !v.hidden).length;
  const total = totalInBooks(views.filter((v) => !v.hidden));
  const sheets = edit && <EditSheets api={api} views={views} edit={edit} onClose={() => setEdit(null)} onRenamed={(name) => book && onPick(name)} />;

  if (book) {
    const v = views.find((x) => sameBook(x.book, book)) ?? blank(book);
    return (
      <>
        <BookDetail api={api} v={v} onBack={() => onPick(null)} onEdit={setEdit} />
        {sheets}
      </>
    );
  }

  if (!views.length)
    return (
      <>
        <section className="card space-y-2 p-4" aria-label="In the books">
          <h2 className="font-semibold">What&apos;s in your sportsbooks?</h2>
          <p className="text-sm text-stone-500">Add the balance in each sportsbook to see the total, then tap a book to break it down.</p>
          <button type="button" className="btn-outline" onClick={() => setEdit({ kind: "balance", book: "" })}>
            + Add a sportsbook
          </button>
        </section>
        {sheets}
      </>
    );

  // Tabs (can go below $0) aren't money sitting in an app: kept out of the total and its chart.
  const isHidden = (b: string) => !!views.find((v) => (v.hidden || v.tab) && sameBook(v.book, b));
  const tabs = tabTotals(views, api.today);
  const series = balanceSeries(api.balances.filter((b) => !isHidden(b.book)));
  const first = series[0];
  const last = series[series.length - 1];
  const totalMoved = series.length > 1 ? movedBetween(api.moves.filter((m) => !isHidden(m.book)), first.date, last.date) : 0;
  return (
    <section className="space-y-3" aria-label="In the books">
      <div className="card p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-stone-500">In the books</p>
            <p className="tnum text-3xl font-bold tracking-tight">{total != null ? usd(total) : "—"}</p>
            {series.length > 1 && (
              <p className="tnum text-sm">
                <span className={tone(last.value - first.value)}>{plusMinus(r2(last.value - first.value))}</span> <span className="text-stone-500">since {prettyDateYear(first.date, api.today)}</span>
                {totalMoved !== 0 && (
                  <span className="block text-stone-500">
                    {totalMoved > 0 ? `${usd(totalMoved)} you put in` : `${usd(-totalMoved)} you took out`} · betting{" "}
                    <span className={tone(last.value - first.value - totalMoved)}>{plusMinus(r2(last.value - first.value - totalMoved))}</span>
                  </span>
                )}
              </p>
            )}
          </div>
          <button type="button" className="btn-outline min-h-9 px-3 text-sm" onClick={() => setEdit({ kind: "balance", book: "" })}>
            + Sportsbook
          </button>
        </div>
        {tabs.count > 0 && (tabs.owe > 0 || tabs.owed > 0) && (
          <p className="tnum mt-1 text-sm" aria-label="Tabs">
            <span className="text-stone-500">Tab{tabs.count > 1 ? "s" : ""}: </span>
            {tabs.owed > 0 && <span className="text-emerald-700 dark:text-emerald-400">{usd(tabs.owed)} owed to you</span>}
            {tabs.owed > 0 && tabs.owe > 0 && <span className="text-stone-500"> · </span>}
            {tabs.owe > 0 && <span className="text-red-700 dark:text-red-400">you owe {usd(tabs.owe)}</span>}
          </p>
        )}
        {series.length > 1 && <Line points={series} label="Total in the books over time" />}
      </div>
      <ul className="grid grid-cols-2 gap-2" aria-label="Sportsbooks">
        {shown.map((v) => (
          <li key={v.book} className={`card flex flex-col overflow-hidden ${v.hidden ? "opacity-60" : ""}`}>
            <button type="button" className="block flex-1 p-3 pb-1 text-left" onClick={() => onPick(v.book)} aria-label={`Open ${v.book}`}>
              <span className="block truncate text-sm font-medium text-stone-500">{v.book}</span>
              {v.tab ? (
                (() => {
                  const t = tabStatus(v, api.today);
                  return (
                    <>
                      <span className={`tnum block text-xl font-semibold ${tone(t.now)}`}>{plusMinus(t.now)}</span>
                      <span className={`block text-xs ${t.action === "carry" ? "text-stone-500" : "font-medium text-amber-700 dark:text-amber-400"}`}>{tabLine(t)}</span>
                      {v.freePlay ? <span className="tnum block text-xs text-sky-700 dark:text-sky-300">Free play {usd(v.freePlay)}</span> : null}
                      {t.left != null && <span className={`tnum block text-xs ${t.left < 0 ? "text-red-700 dark:text-red-400" : "text-stone-500"}`}>{t.left < 0 ? `${usd(-t.left)} over the limit` : `${usd(t.left)} left to bet`}</span>}
                    </>
                  );
                })()
              ) : (
                <>
                  <span className="tnum block text-xl font-semibold">{v.balance != null ? usd(v.balance) : "—"}</span>
                  {v.bonus ? <span className="tnum block text-xs text-sky-700 dark:text-sky-300">incl. {usd(v.bonus)} bonus</span> : null}
                </>
              )}
              <span className="block truncate text-xs text-stone-500">
                {v.result != null && v.result !== 0 ? <span className={tone(v.result)}>{plusMinus(v.result)} · </span> : null}
                {v.asOf ? prettyDateYear(v.asOf, api.today) : "no balance yet"}
              </span>
              {(() => {
                const ro = activeRollover(api);
                if (!api.rolloverReady || !ro || !sameBook(ro.book, v.book)) return null;
                const rv = rolloverView(ro, api.picks as LoggedPick[], api.today);
                return <span className="tnum block text-xs text-sky-700 dark:text-sky-300">Rollover {rv.pct}% · {usd(rv.left)} left</span>;
              })()}
              {v.open > 0 && (
                <span className="block text-xs text-stone-500">
                  {v.open} open{v.out ? ` · ${usd(v.out)} out` : ""}
                </span>
              )}
            </button>
            <div className="flex items-center gap-1 px-1.5 pb-1.5">
              <button type="button" className="btn-ghost min-h-9 px-2 text-sm" onClick={() => setEdit({ kind: "balance", book: v.book })} aria-label={`Update ${v.book} balance`}>
                Update
              </button>
              <OpenLink url={v.url} book={v.book} className="ml-auto" />
            </div>
          </li>
        ))}
      </ul>
      {hiddenCount > 0 && (
        <button type="button" className="btn-ghost text-sm text-stone-500" onClick={() => setShowHidden(!showHidden)}>
          {showHidden ? "Hide hidden books" : `Show ${hiddenCount} hidden`}
        </button>
      )}
      {sheets}
    </section>
  );
}

function BookDetail({ api, v, onBack, onEdit }: { api: SportsApi; v: BookView; onBack: () => void; onEdit: (e: Edit) => void }) {
  const [pct, setPct] = useState<number>(2);
  const [newRo, setNewRo] = useState(false);
  const ro = api.rolloverReady ? activeRollover(api) : null;
  const series = balanceSeries(api.balances, v.book);
  const timeline = bookTimeline(api.balances, api.moves, v.book);
  // A tab's balance isn't money you have: size bets from your bankroll instead.
  const size = !v.tab && v.balance != null && v.balance > 0 ? sizesFrom(v.balance, pct) : null;
  const can = api.sportsbooksReady;
  const t = v.tab ? tabStatus(v, api.today) : null;
  return (
    <section className="card space-y-3 p-4" aria-label={`${v.book} breakdown`}>
      <div className="flex items-center justify-between gap-2">
        <button type="button" className="text-sm text-stone-500 hover:underline" onClick={onBack}>
          ‹ All books
        </button>
        <div className="flex items-center">
          <OpenLink url={v.url} book={v.book} />
          {can && (
            <button type="button" className="btn-ghost min-h-9 px-2 text-sm" onClick={() => onEdit({ kind: "book", v })}>
              {v.url ? "Edit" : "Add link · Edit"}
            </button>
          )}
        </div>
      </div>
      <div className="min-w-0">
        <h2 className="truncate text-lg font-semibold">{v.book}</h2>
        {t ? (
          <>
            <p className={`tnum text-3xl font-bold tracking-tight ${tone(t.now)}`}>{plusMinus(t.now)}</p>
            <p className="text-sm">{t.now < 0 ? `You owe ${usd(-t.now)}` : t.now > 0 ? `They owe you ${usd(t.now)}` : "All square"}{v.freePlay ? <span className="text-sky-700 dark:text-sky-300"> · Free play {usd(v.freePlay)}</span> : null}</p>
            {t.left != null && (
              <p className="tnum text-sm text-stone-500" aria-label="Limit">
                Limit {usd(v.creditLimit!)}
                {v.out ? ` · ${usd(v.out)} in open bets` : ""} ·{" "}
                <span className={t.left < 0 ? "font-medium text-red-700 dark:text-red-400" : "font-medium text-stone-800 dark:text-stone-200"}>{t.left < 0 ? `${usd(-t.left)} over the limit` : `${usd(t.left)} left to bet`}</span>
                <span className="block text-xs">The limit is the book&apos;s money, not yours. Size bets from your bankroll.</span>
              </p>
            )}
            {v.sinceUpdate !== 0 && v.balance != null && <p className="tnum text-xs text-stone-500">{usd(v.balance)} at the last update, {plusMinus(v.sinceUpdate)} from picks since</p>}
          </>
        ) : (
          <p className="tnum text-3xl font-bold tracking-tight">{v.balance != null ? usd(v.balance) : "—"}</p>
        )}
        {!t && v.bonus ? (
          <p className="tnum text-sm">
            Cash {usd(r2(v.balance! - v.bonus))} · <span className="text-sky-700 dark:text-sky-300">Bonus {usd(v.bonus)}</span>
          </p>
        ) : null}
        <p className="text-sm text-stone-500">{v.asOf ? `as of ${prettyDateYear(v.asOf, api.today)}` : "No balance logged yet"}</p>
      </div>

      {v.change != null && (
        <div className="rounded-xl bg-stone-50 p-3 text-sm dark:bg-stone-800/60" aria-label="Since the update before">
          <p>
            Since the update before: <span className={`tnum font-semibold ${tone(v.change)}`}>{plusMinus(v.change)}</span>
          </p>
          {v.moved !== 0 && (
            <p className="text-stone-500">
              {v.moved > 0 ? `${usd(v.moved)} you put in` : `${usd(-v.moved)} you took out`} · betting{" "}
              <span className={`tnum font-medium ${tone(v.result ?? 0)}`}>{plusMinus(v.result ?? 0)}</span>
            </p>
          )}
        </div>
      )}
      {t && (
        <div className={`flex flex-wrap items-center justify-between gap-2 rounded-xl p-3 text-sm ${t.action === "carry" ? "bg-stone-50 dark:bg-stone-800/60" : "bg-amber-50 dark:bg-amber-950/40"}`} aria-label="Square up">
          <span>
            <span className="font-medium">{tabLine(t)}</span>
            <span className="block text-xs text-stone-500">
              {DAYS[v.settleDow ?? 2]}s, once you&apos;re up or down {usd(t.threshold)}
              {v.freePlayPct ? ` · ${v.freePlayPct}% free play on pay-ins` : ""}
            </span>
          </span>
          {t.now !== 0 && can && (
            <button type="button" className="btn-primary min-h-9 px-3 text-sm" onClick={() => onEdit({ kind: "move", book: v.book, move: t.now < 0 ? "deposit" : "withdraw", amount: t.amount })}>
              Square up
            </button>
          )}
        </div>
      )}
      {!t && v.sinceUpdate !== 0 && (
        <p className="text-sm text-stone-500">
          Picks settled since then: <span className={`tnum font-medium ${tone(v.sinceUpdate)}`}>{plusMinus(v.sinceUpdate)}</span>
        </p>
      )}

      <div className="grid grid-cols-3 gap-2">
        <button type="button" className="btn-primary min-h-10 px-2 text-sm" onClick={() => onEdit({ kind: "balance", book: v.book })}>
          Update
        </button>
        {can && (
          <>
            <button type="button" className="btn-outline min-h-10 px-2 text-sm" onClick={() => onEdit({ kind: "move", book: v.book, move: "deposit" })}>
              {v.tab ? "I paid in" : "Deposit"}
            </button>
            <button type="button" className="btn-outline min-h-10 px-2 text-sm" onClick={() => onEdit({ kind: "move", book: v.book, move: "withdraw" })}>
              {v.tab ? "They paid me" : "Withdraw"}
            </button>
          </>
        )}
      </div>
      {api.rolloverReady && !ro && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-sky-300 p-3 text-sm dark:border-sky-800">
          <span className="text-stone-500">Got a bonus to bet through here?</span>
          <button type="button" className="btn-outline min-h-9 shrink-0 px-3 text-sm" onClick={() => setNewRo(true)}>
            + Track a rollover
          </button>
        </div>
      )}
      {ro && !sameBook(ro.book, v.book) && <p className="text-xs text-stone-500">Your rollover is at {ro.book}. One at a time: finish or let that one go to track one here.</p>}
      {newRo && (
        <RolloverSheet
          api={api}
          initial={{ book: v.book, ...(v.bonus ? { bonus_amount: v.bonus } : {}), ...(v.balance != null && v.bonus != null ? { locked_cash: r2(v.balance - v.bonus) } : {}) }}
          onClose={() => setNewRo(false)}
        />
      )}
      {(v.deposited > 0 || v.withdrawn > 0) && (
        <p className="tnum text-sm text-stone-500">
          All time: {usd(v.deposited)} deposited · {usd(v.withdrawn)} withdrawn
        </p>
      )}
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

      {timeline.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-stone-500">History ({timeline.length}) · tap one to fix it</summary>
          <ul className="mt-1 divide-y divide-stone-100 dark:divide-stone-800">
            {timeline.map((e) =>
              e.kind === "balance" ? (
                <li key={e.row.id}>
                  <button type="button" className="flex w-full items-center justify-between gap-2 py-2 text-left" onClick={() => onEdit({ kind: "balance", book: v.book, row: e.row })} aria-label={`Edit the ${e.row.as_of} balance`}>
                    <span>
                      {prettyDateYear(e.row.as_of, api.today)} <span className="text-stone-500">· balance</span>
                    </span>
                    <span className="tnum font-medium">
                      {usd(e.row.balance)}
                      {e.row.bonus ? <span className="ml-1 text-xs font-normal text-sky-700 dark:text-sky-300">({usd(e.row.bonus)} bonus)</span> : null}
                    </span>
                  </button>
                </li>
              ) : (
                <li key={e.row.id}>
                  <button type="button" className="flex w-full items-center justify-between gap-2 py-2 text-left" onClick={() => onEdit({ kind: "move", book: v.book, move: e.row.kind, row: e.row })} aria-label={`Edit the ${e.row.on_date} ${e.row.kind}`}>
                    <span className="min-w-0 truncate">
                      {prettyDateYear(e.row.on_date, api.today)} <span className="text-stone-500">· {v.tab ? (e.row.kind === "deposit" ? "paid in" : "they paid you") : e.row.kind === "deposit" ? "deposit" : "withdrawal"}{e.row.note ? ` · ${e.row.note}` : ""}</span>
                    </span>
                    <span className={`tnum shrink-0 font-medium ${e.row.kind === "deposit" ? "" : "text-stone-500"}`}>
                      {e.row.kind === "deposit" ? "+" : "−"}
                      {usd(e.row.amount)}
                    </span>
                  </button>
                </li>
              ),
            )}
          </ul>
        </details>
      )}
    </section>
  );
}

function EditSheets({ api, views, edit, onClose, onRenamed }: { api: SportsApi; views: BookView[]; edit: Edit; onClose: () => void; onRenamed: (name: string) => void }) {
  if (edit.kind === "balance") return <BalanceSheet api={api} views={views} book={edit.book} row={edit.row} onClose={onClose} />;
  if (edit.kind === "move") return <MoveSheet api={api} v={views.find((x) => sameBook(x.book, edit.book))} book={edit.book} kind={edit.move} row={edit.row} amount={edit.amount} onClose={onClose} />;
  return <BookSheet api={api} views={views} v={edit.v} onClose={onClose} onRenamed={onRenamed} />;
}

function BalanceSheet({ api, views, book, row, onClose }: { api: SportsApi; views: BookView[]; book: string; row?: BalanceRow; onClose: () => void }) {
  const known = views.find((v) => sameBook(v.book, book));
  const [name, setName] = useState(book);
  const [amt, setAmt] = useState(() => (row ? String(row.balance) : known?.balance != null ? String(known.balance) : ""));
  const [bonus, setBonus] = useState(() => (row ? (row.bonus != null ? String(row.bonus) : "") : known?.bonus ? String(known.bonus) : ""));
  const [day, setDay] = useState(row?.as_of ?? api.today);
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    const balance = moneyOrNull(amt);
    const b = views.find((v) => sameBook(v.book, name))?.book ?? name.trim();
    if (!b) return setErr("Which sportsbook?");
    const isTab = !!views.find((v) => v.tab && sameBook(v.book, b));
    if (balance == null || (balance < 0 && !isTab)) return setErr(isTab ? "Type the balance, like -180 or 240." : "Type the balance, like 250.");
    const bon = bonus.trim() ? moneyOrNull(bonus) : null;
    if (bonus.trim() && (bon == null || bon < 0)) return setErr(isTab ? "Free play: type an amount, or leave it empty." : "Bonus funds: type an amount, or leave it empty.");
    if (bon != null && bon > balance && !isTab) return setErr("Bonus funds can't be more than the whole balance.");
    const fields = { book: b.slice(0, 40), balance, as_of: day || api.today, ...(api.sportsbooksReady ? { bonus: bon } : {}) };
    const e = await api.run((sb) => (row ? sb.from("sports_balances").update(fields).eq("id", row.id) : sb.from("sports_balances").insert({ user_id: api.userId, ...fields })));
    if (e) return setErr(e);
    onClose();
  };
  const del = async () => {
    if (!row || !confirm("Delete this balance?")) return;
    const e = await api.run((sb) => sb.from("sports_balances").delete().eq("id", row.id));
    if (e) return setErr(e);
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={row ? `Fix a ${book} balance` : book ? `Update ${book}` : "Add a sportsbook balance"}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {!book && (
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Sportsbook</span>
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
            <span className="mb-1 block font-medium">{known?.tab ? "Balance (minus if you owe)" : "Balance"}</span>
            <input className="input" inputMode={known?.tab ? "text" : "decimal"} value={amt} onChange={(e) => setAmt(e.target.value)} placeholder="$" autoFocus={!!book} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">As of</span>
            <input className="input" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
          </label>
          {api.sportsbooksReady && (
            <label className="col-span-2 text-sm">
              <span className="mb-1 block font-medium">{known?.tab ? "Free play (optional)" : "Bonus funds in it (optional)"}</span>
              <input className="input" inputMode="decimal" value={bonus} onChange={(e) => setBonus(e.target.value)} placeholder={known?.tab ? "$ of free play left" : "$ of the balance that's bonus"} />
            </label>
          )}
        </div>
        <p className="text-xs text-stone-500">{known?.tab ? "What the book shows: minus when you're down (you owe), plus when you're up." : "The whole balance the sportsbook shows, bonus included. The rest counts as your cash."}</p>
        <Err msg={err} />
        <div className="flex items-center justify-between gap-2">
          {row ? (
            <button type="button" className="btn-ghost text-sm text-red-700 dark:text-red-400" onClick={() => void del()}>
              Delete
            </button>
          ) : (
            <span />
          )}
          <button className="btn-primary">Save</button>
        </div>
      </form>
    </Sheet>
  );
}

function MoveSheet({ api, v, book, kind, row, amount: preset, onClose }: { api: SportsApi; v?: BookView; book: string; kind: "deposit" | "withdraw"; row?: MoveRow; amount?: number; onClose: () => void }) {
  const [k, setK] = useState(kind);
  const [amt, setAmt] = useState(row ? String(row.amount) : preset ? String(preset) : "");
  const tab = v?.tab && !row ? tabStatus(v, api.today) : null;
  const typed = moneyOrNull(amt);
  const credit = tab && k === "deposit" && v?.freePlayPct && typed && typed > 0 ? Math.round(typed * v.freePlayPct) / 100 : 0;
  const after = tab && typed && typed > 0 ? r2(tab.now + (k === "deposit" ? typed : -typed)) : null;
  const [day, setDay] = useState(row?.on_date ?? api.today);
  const [note, setNote] = useState(row?.note ?? "");
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    const amount = moneyOrNull(amt);
    if (amount == null || amount <= 0) return setErr("Type an amount, like 100.");
    const fields = { book: book.slice(0, 40), kind: k, amount, on_date: day || api.today, note: note.trim() || null };
    const e = await api.run((sb) => (row ? sb.from("sports_moves").update(fields).eq("id", row.id) : sb.from("sports_moves").insert({ user_id: api.userId, ...fields })));
    if (e) return setErr(e);
    // A tab: the payment moves the balance, and a pay-in adds the book's free play.
    if (tab && after != null) {
      const bonus = api.tabsReady ? r2((v?.freePlay ?? 0) + credit) : undefined;
      const e2 = await api.run((sb) => sb.from("sports_balances").insert({ user_id: api.userId, book: book.slice(0, 40), balance: after, as_of: day || api.today, ...(bonus != null ? { bonus } : {}) }));
      if (e2) return setErr(e2);
    }
    onClose();
  };
  const del = async () => {
    if (!row || !confirm(`Delete this ${row.kind === "deposit" ? "deposit" : "withdrawal"}?`)) return;
    const e = await api.run((sb) => sb.from("sports_moves").delete().eq("id", row.id));
    if (e) return setErr(e);
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={v?.tab ? `${row ? "Fix a payment" : "Square up"} · ${book}` : `${row ? "Fix a" : "Log a"} ${k === "deposit" ? "deposit" : "withdrawal"} · ${book}`}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="flex rounded-xl bg-stone-100 p-1 text-sm dark:bg-stone-800" role="radiogroup" aria-label="Deposit or withdrawal">
          {(["deposit", "withdraw"] as const).map((x) => (
            <button key={x} type="button" role="radio" aria-checked={k === x} onClick={() => setK(x)} className={`min-h-9 flex-1 rounded-lg font-medium ${k === x ? "bg-white shadow-sm dark:bg-stone-950" : "text-stone-500"}`}>
              {v?.tab ? (x === "deposit" ? "I paid in" : "They paid me") : x === "deposit" ? "Deposit" : "Withdraw"}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm">
            <span className="mb-1 block font-medium">Amount</span>
            <input className="input" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} placeholder="$" autoFocus />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">On</span>
            <input className="input" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
          </label>
          <label className="col-span-2 text-sm">
            <span className="mb-1 block font-medium">Note (optional)</span>
            <input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
          </label>
        </div>
        {tab && after != null ? (
          <p className="text-sm" role="status">
            Balance goes to <span className={`tnum font-medium ${tone(after)}`}>{plusMinus(after)}</span>
            {credit ? <span className="text-sky-700 dark:text-sky-300"> · +{usd(credit)} free play ({v!.freePlayPct}%)</span> : null}
          </p>
        ) : (
          <p className="text-xs text-stone-500">Kept apart from wins and losses, so a balance change shows what betting did.</p>
        )}
        <Err msg={err} />
        <div className="flex items-center justify-between gap-2">
          {row ? (
            <button type="button" className="btn-ghost text-sm text-red-700 dark:text-red-400" onClick={() => void del()}>
              Delete
            </button>
          ) : (
            <span />
          )}
          <button className="btn-primary">Save</button>
        </div>
      </form>
    </Sheet>
  );
}

/** Book settings: name (renames it everywhere), link, hidden. */
function BookSheet({ api, views, v, onClose, onRenamed }: { api: SportsApi; views: BookView[]; v: BookView; onClose: () => void; onRenamed: (name: string) => void }) {
  const row = api.books.find((b) => sameBook(b.name, v.book));
  const [name, setName] = useState(v.book);
  const [url, setUrl] = useState(row?.url ?? "");
  const [hidden, setHidden] = useState(v.hidden);
  const [tab, setTab] = useState(v.tab);
  const [dow, setDow] = useState(String(v.settleDow ?? 2));
  const [at, setAt] = useState(v.settleAt != null ? String(v.settleAt) : "100");
  const [fp, setFp] = useState(v.freePlayPct != null ? String(v.freePlayPct) : "");
  const [lim, setLim] = useState(v.creditLimit != null ? String(v.creditLimit) : "");
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    const n = name.trim().slice(0, 40);
    const settleAt = at.trim() ? moneyOrNull(at) : null;
    const pct = fp.trim() ? moneyOrNull(fp.replace("%", "")) : null;
    if (tab && at.trim() && (settleAt == null || settleAt < 0)) return setErr("Square up at: an amount like 100.");
    if (tab && fp.trim() && (pct == null || pct < 0 || pct > 500)) return setErr("Free play: a percent like 50.");
    const limit = lim.trim() ? moneyOrNull(lim) : null;
    if (tab && lim.trim() && (limit == null || limit < 0 || limit > 1000000)) return setErr("Limit: an amount like 300, or leave it empty.");
    const tabFields = api.tabsReady ? { tab, settle_dow: tab ? Number(dow) : null, settle_at: tab ? settleAt : null, free_play_pct: tab ? pct : null, ...(api.limitReady ? { credit_limit: tab ? limit : null } : {}) } : {};
    if (!n) return setErr("Give it a name.");
    const link = url.trim() ? safeUrl(url) : null;
    if (url.trim() && !link) return setErr("That link doesn't look right. Paste the https:// address.");
    const renamed = bookKey(n) !== bookKey(v.book) || n !== v.book;
    const into = views.find((x) => sameBook(x.book, n) && !sameBook(x.book, v.book));
    if (into && !confirm(`${into.book} already exists. Merge ${v.book} into it?`)) return;
    const like = v.book.replace(/[\\%_]/g, (c) => `\\${c}`);
    const e = await api.run(async (sb) => {
      if (renamed) {
        for (const t of ["sports_balances", "sports_moves", "sports_picks", "sports_rollovers"] as const) {
          const { error } = await sb.from(t).update({ book: into?.book ?? n }).ilike("book", like);
          if (error) return { error };
        }
      }
      const other = into ? api.books.find((b) => sameBook(b.name, into.book)) : null;
      if (other) {
        if (row) await sb.from("sports_books").delete().eq("id", row.id);
        return sb.from("sports_books").update({ url: link ?? other.url, hidden, ...tabFields }).eq("id", other.id);
      }
      return row ? sb.from("sports_books").update({ name: n, url: link, hidden, ...tabFields }).eq("id", row.id) : sb.from("sports_books").insert({ user_id: api.userId, name: n, url: link, hidden, ...tabFields });
    });
    if (e) return setErr(e);
    if (renamed) onRenamed(into?.book ?? n);
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={`Edit ${v.book}`}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Name</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Link</span>
          <input className="input" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://… (the site or app page)" />
        </label>
        {api.tabsReady && (
          <div className="space-y-2 rounded-xl bg-stone-50 p-3 dark:bg-stone-800/60">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={tab} onChange={(e) => setTab(e.target.checked)} />
              Runs a tab (you square up instead of depositing first)
            </label>
            {tab && (
              <div className="grid grid-cols-3 gap-2">
                <label className="text-sm">
                  <span className="mb-1 block font-medium">Square up on</span>
                  <select className="input" value={dow} onChange={(e) => setDow(e.target.value)}>
                    {DAYS.map((d, i) => (
                      <option key={d} value={i}>
                        {d}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-sm">
                  <span className="mb-1 block font-medium">Once up or down</span>
                  <input className="input" inputMode="decimal" value={at} onChange={(e) => setAt(e.target.value)} placeholder="$100" />
                </label>
                <label className="text-sm">
                  <span className="mb-1 block font-medium">Free play %</span>
                  <input className="input" inputMode="decimal" value={fp} onChange={(e) => setFp(e.target.value)} placeholder="50" />
                </label>
                {api.limitReady && (
                  <label className="col-span-3 text-sm">
                    <span className="mb-1 block font-medium">Limit (how much they let you bet, optional)</span>
                    <input className="input" inputMode="decimal" value={lim} onChange={(e) => setLim(e.target.value)} placeholder="$300" />
                  </label>
                )}
              </div>
            )}
            {tab && <p className="text-xs text-stone-500">The balance can go below $0 (you owe). Free play is added when you log a pay-in. Tabs stay out of the In the books total.</p>}
          </div>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />
          Hide this book (kept, just out of the total and the cards)
        </label>
        <p className="text-xs text-stone-500">Renaming changes it on every balance, deposit, pick and rollover here.</p>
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
