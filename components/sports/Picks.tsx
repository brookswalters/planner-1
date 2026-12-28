"use client";
// Picks page (/sports/picks): bankroll first, then the rollover, open picks, history and stats. Setup lives in one sheet.
import { useState, type ReactNode } from "react";
import { Sheet } from "@/components/Sheet";
import {
  PICK_KINDS,
  SPORTS,
  bankView,
  bonusWin,
  netByMonth,
  pickNet,
  pickStats,
  stakedIn,
  toWin,
  wonPayout,
  isBonus,
  type Funding,
  type PickKind,
  type PickRow,
  type Result,
  type SlipShot,
} from "@/lib/sports";
import { shortDay } from "@/lib/money";
import { Err, H2, NetBars, ShotButton, fromLocalInput, moneyOrNull, plusMinus, toLocalInput, tone, usd } from "./parts";
import { PicksYear } from "./PicksYear";
import { Books } from "./Books";
import { bookViews, byBook, sameBook } from "@/lib/books";
import { activeRollover, BankrollCard, RolloverCard, RolloverSheet, RolloverStart, useUnit } from "./Rollover";
import { notCounted, rolloverView, unitsOf, type LoggedPick } from "@/lib/rollover";
import { ClosingLine, PromosTab, WeekCard, WhereYouWin } from "./Smart";
import { livePromos, multToOdds, oddsToMult, pickCheck, type Promo } from "@/lib/picks-smart";
import { BoardPicker, type BoardChoice } from "./BoardPicker";
import { CbbLine, MoneyMoves, useAutoClose, useCbbFeed } from "./Cbb";
import { BOARD_SPORTS } from "@/lib/board";
import type { SportsApi } from "./useSports";

const oddsText = (o: number | null) => (o == null ? "" : o > 0 ? `+${o}` : String(o));
const RESULT: Record<Result, string> = { pending: "Open", won: "Won", lost: "Lost", push: "Push", cashout: "Cashed out" };

export function PicksTab({ api }: { api: SportsApi }) {
  const cbb = useCbbFeed();
  useAutoClose(api, cbb.games);
  const [book, setBook] = useState<string | null>(null);
  // Tap an app to see only its picks; the whole page follows.
  const open_ = (b: string | null) => {
    setBook(b);
    setView(null);
    setMore(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const picks = book ? api.picks.filter((p) => sameBook(p.book, book)) : api.picks;
  const views = bookViews(api.balances, api.picks, api.moves, api.books);
  const ym = api.today.slice(0, 7);
  const year = api.today.slice(0, 4);
  const month = pickStats(picks, `${ym}-01`, `${ym}-31`);
  const ytd = pickStats(picks, `${year}-01-01`, `${year}-12-31`);
  const staked = stakedIn(picks, ym);
  const limit = api.settings?.pick_limit ?? null;
  const open = picks.filter((p) => p.result === "pending");
  const settled = picks.filter((p) => p.result !== "pending");
  const unit = useUnit(api);
  const u = book ? null : unit;
  const [editing, setEditing] = useState<Partial<PickRow> | null>(null);
  const [slips, setSlips] = useState<SlipShot[] | null>(null);
  const [view, setView] = useState<"open" | "history" | "stats" | "promos" | null>(null);
  const [promo, setPromo] = useState<Promo | null>(null);
  const promoCount = api.promosReady ? livePromos(api.promos, api.today).length : 0;
  const [setup, setSetup] = useState(false);
  const [newRo, setNewRo] = useState(false);
  const [more, setMore] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const shown = view ?? (open.length || !settled.length ? "open" : "history");
  const outNow = open.reduce((s, p) => s + p.stake, 0);

  const settle = async (p: PickRow, result: Result) => {
    if (result === "cashout") return setEditing({ ...p, result });
    const payout = result === "won" ? (p.payout ?? wonPayout(p)) : result === "push" ? (p.funding === "bonus" ? 0 : p.stake) : null;
    const e = await api.run((sb) => sb.from("sports_picks").update({ result, payout }).eq("id", p.id));
    setErr(e);
  };

  // Settled picks grouped by the day you placed them, newest first, with that day's net.
  const list = settled.slice(0, more ? 200 : 20);
  const days: { day: string; net: number; picks: PickRow[] }[] = [];
  for (const p of list) {
    const last = days[days.length - 1];
    if (last?.day === p.placed_on) {
      last.picks.push(p);
      last.net = Math.round((last.net + pickNet(p)) * 100) / 100;
    } else days.push({ day: p.placed_on, net: pickNet(p), picks: [p] });
  }

  const stat = (label: string, value: ReactNode, sub: string, cls = "") => (
    <div className="min-w-0 px-2 first:pl-0">
      <p className="text-[11px] font-medium uppercase tracking-wide text-stone-500">{label}</p>
      <p className={`tnum text-base font-semibold ${cls}`}>{value}</p>
      <p className="truncate text-xs text-stone-500">{sub}</p>
    </div>
  );
  const record = (s: { won: number; lost: number; push?: number }) => `${s.won}-${s.lost}${s.push ? `-${s.push}` : ""}`;

  return (
    <div className="space-y-4">
      <Books api={api} views={views} book={book} onPick={open_} />

      {/* The one number that matters first: your bankroll if you keep one, else this month. */}
      <section className="card overflow-hidden" aria-label={book ? `${book} picks` : "Picks summary"}>
        <div className="flex items-start justify-between gap-3 p-4 pb-3">
          {u ? (
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-stone-500">Bankroll</p>
              <p className="tnum text-3xl font-bold tracking-tight">{usd(u.now)}</p>
              <p className={`tnum text-sm ${tone(u.now - u.start)}`}>
                {u.now >= u.start ? "+" : "−"}
                {usd(Math.abs(u.now - u.start))} <span className="text-stone-500">since you set {usd(u.start)}</span>
              </p>
            </div>
          ) : (
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-stone-500">This month</p>
              <p className={`tnum text-3xl font-bold tracking-tight ${tone(month.net)}`}>{plusMinus(month.net)}</p>
              <p className="text-sm text-stone-500">{month.won + month.lost + month.push ? record(month) : "No picks settled yet"}</p>
            </div>
          )}
          {u && (
            <div className="rounded-xl bg-stone-100 px-3 py-2 text-right dark:bg-stone-800">
              <p className="text-[11px] font-medium uppercase tracking-wide text-stone-500">Unit</p>
              <p className="tnum text-lg font-semibold">{usd(u.unit)}</p>
            </div>
          )}
        </div>
        <div className="grid grid-cols-3 divide-x divide-stone-100 border-t border-stone-100 px-4 py-3 dark:divide-stone-800 dark:border-stone-800">
          {u ? stat("This month", plusMinus(month.net), record(month), tone(month.net)) : stat(year, plusMinus(ytd.net), ytd.roi != null ? `${ytd.roi > 0 ? "+" : ""}${ytd.roi}% back` : "—", tone(ytd.net))}
          {u ? stat(year, plusMinus(ytd.net), ytd.roi != null ? `${ytd.roi > 0 ? "+" : ""}${ytd.roi}% back` : "—", tone(ytd.net)) : stat("Record", ytd.won + ytd.lost + ytd.push ? record(ytd) : "—", year)}
          {stat("Open", open.length, outNow ? `${usd(outNow)} out` : "none")}
        </div>
        {limit != null && <LimitMeter staked={staked} limit={limit} />}
        {u && u.now < u.start * 0.5 && <p className="border-t border-stone-100 px-4 py-2 text-sm font-medium text-amber-700 dark:border-stone-800 dark:text-amber-400">Down more than half. A good point to stop and take a break.</p>}
      </section>

      {(!book || sameBook(activeRollover(api)?.book, book)) && <RolloverCard api={api} onBook={book ? undefined : open_} />}

      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-primary flex-1 sm:flex-none" onClick={() => setEditing({ placed_on: api.today, kind: "straight", result: "pending", book })}>
          + Add a pick
        </button>
        <ShotButton<{ slips: SlipShot[] }> mode="slips" label="📷 Scan slips" onRead={(o) => setSlips(o.slips)} />
      </div>
      <Err msg={err} />

      {(picks.length > 0 || (api.promosReady && !book)) && (
        <div className="flex rounded-xl bg-stone-100 p-1 text-sm dark:bg-stone-800" role="tablist" aria-label="Picks views">
          {(
            [
              ["open", `Open${open.length ? ` · ${open.length}` : ""}`],
              ["history", "History"],
              ["stats", "Stats"],
              ...(api.promosReady && !book ? ([["promos", `Promos${promoCount ? ` · ${promoCount}` : ""}`]] as const) : []),
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={shown === id}
              onClick={() => setView(id)}
              className={`min-h-9 flex-1 rounded-lg font-medium ${shown === id ? "bg-white shadow-sm dark:bg-stone-950" : "text-stone-500"}`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {shown === "promos" && (
        <PromosTab
          api={api}
          onUse={(p) => {
            setPromo(p);
            setEditing({ placed_on: api.today, kind: "straight", result: "pending", book: p.book, note: p.title, ...(p.kind === "bonus_bet" ? { funding: "bonus" as const, ...(p.amount ? { stake: p.amount } : {}) } : {}) });
          }}
        />
      )}

      {picks.length === 0 && shown !== "promos" && (
        <div className="card p-6 text-center">
          <p className="font-medium">No picks yet</p>
          <p className="mt-1 text-sm text-stone-500">Add one, or scan a few bet slips and they&apos;ll fill themselves in.</p>
        </div>
      )}

      {shown === "open" && !book && <MoneyMoves games={cbb.games} today={api.today} />}
      {shown === "open" && cbb.error && <p className="text-xs text-stone-500">Model feed: {cbb.error}</p>}
      {shown === "open" && picks.length > 0 &&
        (open.length ? (
          <ul className="space-y-2" aria-label="Open picks">
            {open.map((p) => (
              <li key={p.id} className="card space-y-3 p-4">
                <button type="button" className="block w-full text-left" onClick={() => setEditing(p)} aria-label={`Edit ${p.pick}`}>
                  <span className="flex items-start justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block font-semibold">
                        {p.pick}
                        <Tags p={p} />
                      </span>
                      <span className="block truncate text-sm text-stone-500">
                        {p.event}
                        {p.book && book ? ` · ${p.book}` : ""}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="tnum block font-semibold">{usd(p.stake)}</span>
                      {p.odds != null && (
                        <span className="tnum block text-xs text-stone-500">
                          {oddsText(p.odds)} · wins {usd(p.funding === "bonus" ? bonusWin(p.stake, p.odds) : (toWin(p.stake, p.odds) ?? 0) - p.stake)}
                        </span>
                      )}
                    </span>
                  </span>
                </button>
                {cbb.games.length > 0 && <CbbLine p={p} games={cbb.games} />}
                {p.book && !book && <BookChip book={p.book} onOpen={open_} />}
                <div className="grid grid-cols-4 gap-1.5" role="group" aria-label={`Settle ${p.pick}`}>
                  {(["won", "lost", "push", "cashout"] as Result[]).map((r) => (
                    <button
                      key={r}
                      type="button"
                      className={`min-h-9 rounded-lg text-sm font-medium ${r === "won" ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : r === "lost" ? "bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-300" : "bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-300"}`}
                      onClick={() => void settle(p, r)}
                    >
                      {r === "cashout" ? "Cash out" : RESULT[r]}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="card p-4 text-center text-sm text-stone-500">Nothing open. Settled picks are under History.</p>
        ))}

      {shown === "history" && picks.length > 0 && (
        <section className="space-y-3" aria-label="History">
          {days.length === 0 && <p className="card p-4 text-center text-sm text-stone-500">Nothing settled yet.</p>}
          {days.map((d) => (
            <div key={d.day} className="space-y-1">
              <div className="flex items-baseline justify-between px-1 text-xs font-medium uppercase tracking-wide text-stone-500">
                <span>{shortDay(d.day)}</span>
                <span className={`tnum ${tone(d.net)}`}>{plusMinus(d.net)}</span>
              </div>
              <ul className="card divide-y divide-stone-100 dark:divide-stone-800">
                {d.picks.map((p) => {
                  const net = pickNet(p);
                  return (
                    <li key={p.id} className="flex items-center gap-1 pr-2">
                      <button type="button" className="flex min-w-0 flex-1 items-center justify-between gap-3 py-3 pl-4 pr-1 text-left" onClick={() => setEditing(p)} aria-label={`Edit ${p.pick}`}>
                        <span className="min-w-0">
                          <span className="block truncate font-medium">
                            {p.pick} <span className="font-normal text-stone-500">{oddsText(p.odds)}</span>
                            <Tags p={p} />
                          </span>
                          <span className="block truncate text-sm text-stone-500">
                            {p.event} · {RESULT[p.result]}
                          </span>
                        </span>
                        <span className={`tnum shrink-0 font-semibold ${tone(net)}`}>{plusMinus(net)}</span>
                      </button>
                      {p.book && !book && <BookChip book={p.book} onOpen={open_} small />}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          {settled.length > list.length && (
            <button type="button" className="btn-ghost text-sm" onClick={() => setMore(true)}>
              Show all {settled.length}
            </button>
          )}
        </section>
      )}

      {shown === "stats" && picks.length > 0 && (
        <div className="space-y-4">
          {api.promosReady && <WeekCard api={api} picks={picks} views={book ? [] : views} unit={u?.unit ?? null} onBook={open_} onPromos={() => setView("promos")} />}
          <WhereYouWin picks={picks} />
          {api.promosReady && <ClosingLine picks={picks} />}
          {api.extras && !book && <Bank api={api} />}
          {!book && byBook(picks).some((b) => b.book !== "No book") && (
            <section className="card divide-y divide-stone-100 px-4 text-sm dark:divide-stone-800" aria-label="By sportsbook">
              <h2 className="py-3 font-semibold">By sportsbook</h2>
              {byBook(picks).map((b) => (
                <p key={b.book} className="flex items-center justify-between gap-2 py-2">
                  {b.book === "No book" ? (
                    <span className="text-stone-500">No book</span>
                  ) : (
                    <button type="button" className="text-left font-medium hover:underline" onClick={() => open_(b.book)}>
                      {b.book} ›
                    </button>
                  )}
                  <span className="flex items-baseline gap-3">
                    <span className="text-stone-500">
                      {b.won}-{b.lost}
                    </span>
                    <span className={`tnum font-medium ${tone(b.net)}`}>{plusMinus(b.net)}</span>
                  </span>
                </p>
              ))}
            </section>
          )}
          <section className="card space-y-3 p-4" aria-label="Last 6 months">
            <H2>Last 6 months</H2>
            <NetBars rows={netByMonth(picks, api.today)} label="Net by month" />
          </section>
          {(ytd.bySport.length > 1 || ytd.bonus.count > 0 || ytd.live.count > 0) && (
            <section className="card divide-y divide-stone-100 px-4 text-sm dark:divide-stone-800" aria-label="Cash, bonus and live">
              {ytd.bySport.length > 1 &&
                ytd.bySport.map((b) => (
                  <p key={b.sport} className="flex justify-between py-2">
                    <span>{b.sport}</span>
                    <span className={`tnum font-medium ${tone(b.net)}`}>{plusMinus(b.net)}</span>
                  </p>
                ))}
              {(ytd.bonus.count > 0 || ytd.live.count > 0) && (
                <>
                  <p className="flex justify-between py-2">
                    <span>
                      Your cash <span className="text-stone-500">{record(ytd.cash)}</span>
                    </span>
                    <span className={`tnum font-medium ${tone(ytd.cash.net)}`}>{plusMinus(ytd.cash.net)}</span>
                  </p>
                  {ytd.bonus.count > 0 && (
                    <p className="flex justify-between py-2">
                      <span>
                        Bonus bets <span className="text-stone-500">{record(ytd.bonus)}</span>
                      </span>
                      <span className={`tnum font-medium ${tone(ytd.bonus.net)}`}>{plusMinus(ytd.bonus.net)}</span>
                    </p>
                  )}
                  {ytd.live.count > 0 && (
                    <p className="flex justify-between py-2">
                      <span>
                        Live bets <span className="text-stone-500">{record(ytd.live)}</span>
                      </span>
                      <span className={`tnum font-medium ${tone(ytd.live.net)}`}>{plusMinus(ytd.live.net)}</span>
                    </p>
                  )}
                </>
              )}
            </section>
          )}
          <PicksYear api={{ ...api, picks }} />
        </div>
      )}

      <button type="button" className="btn-ghost w-full text-sm text-stone-500" onClick={() => setSetup(true)}>
        ⚙︎ Bankroll, rollover and monthly amount
      </button>

      {setup && (
        <Sheet open title="Picks setup" onClose={() => setSetup(false)}>
          <div className="space-y-4">
            {api.rolloverReady && !activeRollover(api) && (
              <RolloverStart
                onStart={() => {
                  setSetup(false);
                  setNewRo(true);
                }}
              />
            )}
            <BankrollCard api={api} />
            <LimitForm api={api} limit={limit} />
            {!api.extras && (
              <p className="text-xs text-stone-500">
                To mark bonus bets and live bets and keep track of what you&apos;ve banked, run <code>supabase/migrations/20270202000000_picks_extras.sql</code> in Supabase.
              </p>
            )}
          </div>
        </Sheet>
      )}
      {newRo && <RolloverSheet api={api} initial={{}} onClose={() => setNewRo(false)} />}
      {editing && (
        <PickSheet
          api={api}
          initial={editing}
          promo={promo}
          onClose={() => {
            setEditing(null);
            setPromo(null);
          }}
        />
      )}
      {slips && <SlipsSheet api={api} slips={slips} onClose={() => setSlips(null)} />}
    </div>
  );
}

/** A sportsbook name that opens its breakdown. */
function BookChip({ book, onOpen, small }: { book: string; onOpen: (b: string) => void; small?: boolean }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(book)}
      className={`shrink-0 truncate rounded-full bg-stone-100 font-medium text-stone-600 hover:bg-stone-200 dark:bg-stone-800 dark:text-stone-300 dark:hover:bg-stone-700 ${small ? "max-w-24 px-2 py-1 text-xs" : "max-w-full px-2.5 py-1 text-xs"}`}
      aria-label={`Show ${book}`}
    >
      {book} ›
    </button>
  );
}

function Tags({ p }: { p: Pick<PickRow, "funding" | "live"> }) {
  return (
    <>
      {isBonus(p.funding) && <span className="ml-1.5 rounded bg-sky-100 px-1.5 py-0.5 text-xs font-medium text-sky-800 dark:bg-sky-900/50 dark:text-sky-200">Bonus</span>}
      {p.live && <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">Live</span>}
    </>
  );
}

/** Winnings you've moved out of the apps vs what's still in them. Just a number you keep; nothing is blocked. */
function Bank({ api }: { api: SportsApi }) {
  const banked = api.settings?.banked ?? 0;
  const b = bankView(api.picks, banked);
  const [mode, setMode] = useState<"add" | "set" | null>(null);
  const [v, setV] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    const amt = moneyOrNull(v);
    if (amt == null || amt < 0) return setErr("Type an amount.");
    const next = Math.round((mode === "add" ? banked + amt : amt) * 100) / 100;
    const e = await api.run((sb) => sb.from("sports_settings").upsert({ user_id: api.userId, banked: next, updated_at: new Date().toISOString() }, { onConflict: "user_id" }));
    if (e) return setErr(e);
    setMode(null);
    setV("");
    setErr(null);
  };
  if (b.up <= 0 && banked <= 0 && !mode) return null;
  return (
    <section className="card space-y-2 p-4" aria-label="Banked">
      <div className="grid grid-cols-3 gap-2 text-center">
        <div>
          <p className="text-xs uppercase tracking-wide text-stone-500">Up overall</p>
          <p className={`tnum text-lg font-semibold ${tone(b.up)}`}>{plusMinus(b.up)}</p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-wide text-stone-500">Banked</p>
          <p className="tnum text-lg font-semibold text-emerald-700 dark:text-emerald-400">{usd(b.banked)}</p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-wide text-stone-500">Still in the apps</p>
          <p className="tnum text-lg font-semibold">{usd(b.inApps)}</p>
        </div>
      </div>
      {mode ? (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label className="flex-1 text-sm">
            <span className="mb-1 block font-medium">{mode === "add" ? "Amount you moved out" : "Total banked"}</span>
            <input className="input" inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} placeholder="$" autoFocus />
          </label>
          <button className="btn-primary">Save</button>
          <button type="button" className="btn-ghost" onClick={() => setMode(null)}>
            Cancel
          </button>
        </form>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn-outline min-h-9 px-3 text-sm" onClick={() => setMode("add")}>
            + Bank some
          </button>
          <button type="button" className="btn-ghost min-h-9 px-2 text-sm" onClick={() => (setV(String(banked)), setMode("set"))}>
            Fix the total
          </button>
          {b.inApps > 0 && <p className="text-xs text-stone-500">Withdrew some? Add it here so it counts as banked.</p>}
        </div>
      )}
      <Err msg={err} />
    </section>
  );
}

/** This month's picks against the monthly amount you set. */
function LimitMeter({ staked, limit }: { staked: number; limit: number }) {
  const pct = limit ? Math.min(100, (staked / limit) * 100) : 100;
  const over = staked > limit;
  return (
    <section className="space-y-1.5 border-t border-stone-100 px-4 py-3 dark:border-stone-800" aria-label="Monthly amount">
      <p className="text-sm">
        <span className="tnum font-medium">{usd(staked)}</span> of {usd(limit)} put in this month
      </p>
      <div className="h-1.5 rounded-full bg-stone-100 dark:bg-stone-800">
        <div className={`h-1.5 rounded-full ${over ? "bg-red-600" : pct > 80 ? "bg-amber-500" : "bg-emerald-600"}`} style={{ width: `${pct}%` }} />
      </div>
      {over && <p className="text-sm font-medium text-red-700 dark:text-red-400">{usd(staked - limit)} over the amount you set.</p>}
    </section>
  );
}

function LimitForm({ api, limit }: { api: SportsApi; limit: number | null }) {
  const [v, setV] = useState(limit != null ? String(limit) : "");
  const [msg, setMsg] = useState<string | null>(null);
  const save = async () => {
    const amt = moneyOrNull(v);
    const e = await api.run((sb) => sb.from("sports_settings").upsert({ user_id: api.userId, pick_limit: amt, updated_at: new Date().toISOString() }, { onConflict: "user_id" }));
    setMsg(e ?? "Saved.");
  };
  return (
    <form
      className="card space-y-2 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <h2 className="font-semibold">Monthly amount</h2>
      <p className="text-sm text-stone-500">The most you want to put in each month. Bonus bets don&apos;t count.</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex-1 text-sm">
          <span className="mb-1 block font-medium">Monthly amount for picks</span>
          <input className="input" inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} placeholder="Leave empty for none" />
        </label>
        <button className="btn-primary">Save</button>
      </div>
      {msg && <p className="text-sm text-stone-500" role="status">{msg}</p>}
    </form>
  );
}

function PickSheet({ api, initial, promo, onClose }: { api: SportsApi; initial: Partial<PickRow>; promo?: Promo | null; onClose: () => void }) {
  const [f, setF] = useState({
    placed_on: initial.placed_on ?? api.today,
    event_at: toLocalInput(initial.event_at ?? null),
    sport: initial.sport ?? "",
    event: initial.event ?? "",
    pick: initial.pick ?? "",
    kind: (initial.kind ?? "straight") as PickKind,
    odds: initial.odds != null ? String(initial.odds) : "",
    stake: initial.stake != null ? String(initial.stake) : "",
    result: (initial.result ?? "pending") as Result,
    payout: initial.payout != null ? String(initial.payout) : "",
    book: initial.book ?? "",
    note: initial.note ?? "",
    funding: (initial.funding ?? "cash") as Funding,
    live: !!initial.live,
    close_odds: initial.close_odds != null ? String(initial.close_odds) : "",
    mult: initial.kind === "pickem" && initial.odds != null ? String(oddsToMult(initial.odds)) : "",
  });
  const [err, setErr] = useState<string | null>(null);
  const [board, setBoard] = useState(false);
  const lastBook = api.picks.find((p) => p.book)?.book ?? null;
  const lastSport = api.picks.find((p) => p.sport && BOARD_SPORTS.includes(p.sport))?.sport ?? "NFL";
  const fromBoard = (c: BoardChoice) => {
    setF({
      ...f,
      event: c.event.slice(0, 200),
      sport: c.sport,
      event_at: toLocalInput(c.event_at ?? null),
      ...(c.pick != null ? { pick: c.pick.slice(0, 200), kind: c.kind as PickKind, odds: c.odds != null ? String(c.odds) : "", mult: "" } : {}),
      book: f.book.trim() || c.book || lastBook || "",
    });
    setBoard(false);
  };
  const set = (k: Exclude<keyof typeof f, "live">) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const bonus = f.funding === "bonus";
  const pickem = f.kind === "pickem";
  const odds = pickem ? (f.mult.trim() ? multToOdds(Number(f.mult.replace(/x$/i, ""))) : null) : f.odds.trim() ? Number(f.odds.replace(/^\+/, "")) : null;
  const close = f.close_odds.trim() ? Number(f.close_odds.replace(/^\+/, "")) : null;
  const stake = moneyOrNull(f.stake);
  const win = stake && odds != null && Math.abs(odds) >= 100 ? (bonus ? bonusWin(stake, odds) : toWin(stake, odds)) : null;
  const u = useUnit(api);
  const ro = activeRollover(api);
  const roBook = ro && f.book.trim() && (f.book.trim().toLowerCase().includes(ro.book.toLowerCase()) || ro.book.toLowerCase().includes(f.book.trim().toLowerCase()));
  const roWhy = ro && roBook ? notCounted(ro, { kind: f.kind, odds, funding: f.funding, result: f.result } as PickRow) : null;
  // A bet toward the rollover is sized against the rollover's balance; anything else against your unit.
  const roSize = ro && roBook && !roWhy ? rolloverView(ro, api.picks as LoggedPick[], api.today).safeBet : null;
  const units = u && stake && !bonus && f.funding !== "bonus_cash" && roSize == null ? unitsOf(stake, u.unit) : null;
  const checks = f.result === "pending" ? pickCheck({ picks: api.picks, today: api.today, stake, odds: odds != null && Number.isFinite(odds) ? odds : null, kind: f.kind, bonus: bonus || f.funding === "bonus_cash", limit: api.settings?.pick_limit ?? null, editingId: initial.id }) : [];
  const save = async () => {
    if (!f.event.trim() || !f.pick.trim()) return setErr("Add the game and your pick.");
    if (!stake || stake <= 0) return setErr("Add how much you put in.");
    if (pickem && f.mult.trim() && odds == null) return setErr("The payout looks like 3x or 6x.");
    if (odds != null && (Number.isNaN(odds) || Math.abs(odds) < 100)) return setErr("Odds look like +150 or -110.");
    if (close != null && (Number.isNaN(close) || Math.abs(close) < 100)) return setErr("Closing odds look like +150 or -110.");
    const payout = moneyOrNull(f.payout);
    const row = {
      placed_on: f.placed_on || api.today,
      event_at: fromLocalInput(f.event_at),
      sport: f.sport || null,
      event: f.event.trim().slice(0, 200),
      pick: f.pick.trim().slice(0, 200),
      kind: f.kind,
      odds: odds == null ? null : Math.round(odds),
      stake,
      result: f.result,
      payout: f.result === "won" ? (payout ?? win) : f.result === "cashout" ? (payout ?? 0) : f.result === "push" ? (bonus ? 0 : stake) : null,
      book: f.book.trim().slice(0, 40) || null,
      note: f.note.trim() || null,
      ...(api.extras ? { funding: f.funding, live: f.live } : {}),
      ...(api.promosReady ? { close_odds: close == null || pickem ? null : Math.round(close) } : {}),
    };
    const e = await api.run((sb) => (initial.id ? sb.from("sports_picks").update(row).eq("id", initial.id) : sb.from("sports_picks").insert({ ...row, user_id: api.userId })));
    if (e) return setErr(/funding_check/.test(e) ? "Bonus funds needs the latest Picks update run in Supabase first. Pick My cash or Free bet for now." : e);
    if (promo && !initial.id) await api.run((sb) => sb.from("sports_promos").update({ used_on: api.today }).eq("id", promo.id));
    onClose();
  };
  const remove = async () => {
    if (!initial.id || !confirm("Delete this pick?")) return;
    const e = await api.run((sb) => sb.from("sports_picks").delete().eq("id", initial.id!));
    if (e) return setErr(e);
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={initial.id ? "Edit pick" : "Add a pick"}>
      {board ? (
        <BoardPicker sport={f.sport || lastSport} book={f.book.trim() || lastBook} onPick={fromBoard} onClose={() => setBoard(false)} />
      ) : (
        <div className="space-y-3">
          {!initial.id && (
            <button type="button" className="btn-outline w-full" onClick={() => setBoard(true)}>
              📋 Pick from the board
            </button>
          )}
          <div className="grid grid-cols-2 gap-3">
            <label className="col-span-2 text-sm">
              <span className="mb-1 block font-medium">Game or event</span>
              <input className="input" value={f.event} onChange={set("event")} placeholder="Chiefs vs Bills" />
            </label>
            <label className="col-span-2 text-sm">
              <span className="mb-1 block font-medium">Pick</span>
              <input className="input" value={f.pick} onChange={set("pick")} placeholder="Chiefs -3.5" />
            </label>
            {pickem ? (
              <label className="text-sm">
                <span className="mb-1 block font-medium">Pays</span>
                <input className="input" inputMode="decimal" value={f.mult} onChange={set("mult")} placeholder="6x" />
              </label>
            ) : (
              <label className="text-sm">
                <span className="mb-1 block font-medium">Odds</span>
                <input className="input" inputMode="numeric" value={f.odds} onChange={set("odds")} placeholder="-110" />
              </label>
            )}
            <label className="text-sm">
              <span className="mb-1 block font-medium">Put in</span>
              <input className="input" inputMode="decimal" value={f.stake} onChange={set("stake")} placeholder="$" />
            </label>
            {win != null && stake && (
              <p className="col-span-2 -mt-1 text-sm text-stone-500">
                {bonus ? `Pays ${usd(win)} if it hits (a free bet's stake doesn't come back).` : `Pays ${usd(win)} if it hits (${usd(win - stake)} profit${f.funding === "bonus_cash" ? "; a loss costs your cash nothing" : ""}).`}
              </p>
            )}
            {units != null && units > 1 && (
              <p className={`col-span-2 -mt-1 text-sm ${units > 3 ? "font-medium text-amber-700 dark:text-amber-400" : "text-stone-500"}`} role="note">
                That&apos;s {units} units (your unit is {usd(u!.unit)}).{units > 3 ? " Bigger than you planned to bet." : ""}
              </p>
            )}
            {checks.length > 0 && (
              <ul className="col-span-2 -mt-1 space-y-0.5 text-sm" aria-label="Before you place it">
                {checks.map((c) => (
                  <li key={c.text} className={c.tone === "warn" ? "font-medium text-amber-700 dark:text-amber-400" : "text-stone-500"}>
                    {c.text}
                  </li>
                ))}
              </ul>
            )}
            {promo && <p className="col-span-2 -mt-1 text-sm text-sky-700 dark:text-sky-300">Using: {promo.title}. Saving marks it used.</p>}
            {ro && roBook && (
              <p className="col-span-2 -mt-1 text-sm text-stone-500" role="note">
                {roWhy ? `Won't count toward your ${ro.book} rollover: ${roWhy}.` : `Counts toward your ${ro.book} rollover once it settles: all of it if it loses, the smaller of your bet or your win if it wins.`}
              </p>
            )}
            {roSize != null && stake != null && stake > roSize * 1.2 && (
              <p className="col-span-2 -mt-1 text-sm font-medium text-amber-700 dark:text-amber-400" role="note">
                Bigger than the {usd(roSize)} rollover bet size: a bad run could empty the balance before you finish.
              </p>
            )}
            {api.extras && (
              <>
                <label className="text-sm">
                  <span className="mb-1 block font-medium">Paid with</span>
                  <select className="input" value={f.funding} onChange={set("funding")}>
                    <option value="cash">My cash</option>
                    <option value="bonus">Free bet (stake doesn&apos;t come back)</option>
                    <option value="bonus_cash">Bonus funds (stake comes back)</option>
                  </select>
                </label>
                <label className="flex items-center gap-2 self-end pb-2 text-sm font-medium">
                  <input type="checkbox" className="size-5" checked={f.live} onChange={(e) => setF({ ...f, live: e.target.checked })} />
                  Live bet
                </label>
              </>
            )}
            <label className="text-sm">
              <span className="mb-1 block font-medium">Kind</span>
              <select className="input" value={f.kind} onChange={set("kind")}>
                {PICK_KINDS.filter((k) => k.id !== "pickem" || api.promosReady || f.kind === "pickem").map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              <span className="mb-1 block font-medium">Sport</span>
              <select className="input" value={f.sport} onChange={set("sport")}>
                <option value="">—</option>
                {SPORTS.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              <span className="mb-1 block font-medium">Placed</span>
              <input className="input" type="date" value={f.placed_on} onChange={set("placed_on")} />
            </label>
            <label className="text-sm">
              <span className="mb-1 block font-medium">Sportsbook</span>
              <input className="input" value={f.book} onChange={set("book")} />
            </label>
            <label className="text-sm">
              <span className="mb-1 block font-medium">Result</span>
              <select className="input" value={f.result} onChange={set("result")}>
                {(Object.keys(RESULT) as Result[]).map((r) => (
                  <option key={r} value={r}>
                    {RESULT[r]}
                  </option>
                ))}
              </select>
            </label>
            {(f.result === "won" || f.result === "cashout") && (
              <label className="text-sm">
                <span className="mb-1 block font-medium">Paid back</span>
                <input className="input" inputMode="decimal" value={f.payout} onChange={set("payout")} placeholder={win ? usd(win) : "$"} />
              </label>
            )}
            {api.promosReady && !pickem && (
              <label className="text-sm">
                <span className="mb-1 block font-medium">Closing odds</span>
                <input className="input" inputMode="numeric" value={f.close_odds} onChange={set("close_odds")} placeholder="at game time" />
              </label>
            )}
            <label className="col-span-2 text-sm">
              <span className="mb-1 block font-medium">Game time</span>
              <input className="input" type="datetime-local" value={f.event_at} onChange={set("event_at")} aria-label="Game time" />
            </label>
            <label className="col-span-2 text-sm">
              <span className="mb-1 block font-medium">Note</span>
              <input className="input" value={f.note} onChange={set("note")} />
            </label>
          </div>
          <Err msg={err} />
          <div className="flex justify-end gap-2">
            {initial.id && (
              <button type="button" className="btn-ghost mr-auto text-red-700" onClick={() => void remove()}>
                Delete
              </button>
            )}
            <button type="button" className="btn-primary" onClick={() => void save()}>
              Save
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

/** Slips read from screenshots: untick any you don't want, then Add. Ones you already have are unticked. */
function SlipsSheet({ api, slips, onClose }: { api: SportsApi; slips: SlipShot[]; onClose: () => void }) {
  const key = (s: { event: string; pick: string; stake: number; placed_on: string | null }) => `${s.event}|${s.pick}|${s.stake}|${s.placed_on ?? ""}`.toLowerCase();
  const have = new Set(api.picks.map(key));
  const [on, setOn] = useState(() => new Set(slips.map((s, i) => (have.has(key({ ...s, placed_on: s.placed_on ?? api.today })) ? -1 : i)).filter((i) => i >= 0)));
  const [err, setErr] = useState<string | null>(null);
  const add = async () => {
    const rows = slips
      .filter((_, i) => on.has(i))
      .map((s) => ({
        user_id: api.userId,
        placed_on: s.placed_on ?? api.today,
        event_at: s.event_at,
        sport: s.sport,
        event: s.event,
        pick: s.pick,
        kind: s.kind,
        odds: s.odds,
        stake: s.stake,
        result: s.result,
        payout: s.result === "won" ? (s.payout ?? wonPayout(s)) : s.result === "push" ? (s.funding === "bonus" ? 0 : s.stake) : s.result === "cashout" ? (s.payout ?? 0) : null,
        book: s.book,
        note: null,
        ...(api.extras ? { funding: s.funding, live: s.live } : {}),
      }));
    const e = await api.run((sb) => sb.from("sports_picks").insert(rows));
    if (e) return setErr(e);
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title="Picks from your slips">
      <div className="space-y-3">
        <ul className="divide-y divide-stone-100 dark:divide-stone-800">
          {slips.map((s, i) => (
            <li key={i}>
              <label className="flex items-start gap-3 py-2">
                <input
                  type="checkbox"
                  className="mt-1 size-5"
                  checked={on.has(i)}
                  onChange={() => {
                    const next = new Set(on);
                    if (next.has(i)) next.delete(i);
                    else next.add(i);
                    setOn(next);
                  }}
                />
                <span className="min-w-0">
                  <span className="block font-medium">
                    {s.pick} <span className="text-stone-500">{oddsText(s.odds)}</span>
                    <Tags p={s} />
                  </span>
                  <span className="block text-sm text-stone-500">
                    {s.event} · {usd(s.stake)} · {RESULT[s.result]}
                    {s.payout ? ` (${usd(s.payout)} back)` : ""}
                    {s.book ? ` · ${s.book}` : ""}
                    {have.has(key({ ...s, placed_on: s.placed_on ?? api.today })) ? " · already added" : ""}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
        <p className="text-xs text-stone-500">Only the screenshots you picked were sent to Claude to read. Nothing is saved until you tap Add.</p>
        <Err msg={err} />
        <div className="flex justify-end">
          <button type="button" className="btn-primary" disabled={!on.size} onClick={() => void add()}>
            Add {on.size}
          </button>
        </div>
      </div>
    </Sheet>
  );
}
