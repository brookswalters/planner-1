"use client";
// Picks: a rollover to finish and a bankroll with a unit size. Picks page only; never sent to Claude.
import { useState } from "react";
import { Sheet } from "@/components/Sheet";
import { bookViews, tabTotals, totalInBooks } from "@/lib/books";
import { bankrollNow, HOLD, rolloverView, unitSize, unitsOf, type LoggedPick, type Rollover } from "@/lib/rollover";
import { prettyDateYear } from "@/lib/time";
import { Err, moneyOrNull, tone, usd } from "./parts";
import type { SportsApi } from "./useSports";

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Your unit, or null with no bankroll set. */
export function useUnit(api: SportsApi) {
  const s = api.settings;
  if (!api.rolloverReady || s?.bankroll == null) return null;
  const now = bankrollNow(s.bankroll, s.bankroll_since, api.picks as LoggedPick[]);
  return { start: s.bankroll, now, pct: s.unit_pct, unit: unitSize(s.bankroll, now, s.unit_pct) };
}

export const activeRollover = (api: SportsApi) => api.rollovers.find((r) => r.status === "active") ?? null;

export function RolloverCard({ api, onBook }: { api: SportsApi; onBook?: (book: string) => void }) {
  const r = activeRollover(api);
  const u = useUnit(api);
  const [edit, setEdit] = useState<Partial<Rollover> | null>(null);
  const [upd, setUpd] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!api.rolloverReady || !r) return null;
  const v = rolloverView(r, api.picks as LoggedPick[], api.today);
  // With the balance known, the rollover's own bet size is the guide; otherwise compare the pace with your unit.
  const perDayUnits = u && v.safeBet == null ? unitsOf(v.perDay, u.unit) : null;
  const close = async (status: "done" | "dropped") => {
    if (status === "dropped" && !confirm("Stop tracking this rollover? The bonus it was for usually goes with it.")) return;
    setErr(await api.run((sb) => sb.from("sports_rollovers").update({ status }).eq("id", r.id)));
  };

  const tile = (label: string, value: string, sub?: string) => (
    <div className="rounded-xl bg-white/70 px-3 py-2 dark:bg-stone-950/50">
      <p className="text-[11px] font-medium uppercase tracking-wide text-stone-500">{label}</p>
      <p className="tnum text-lg font-semibold">{value}</p>
      {sub && <p className="text-xs text-stone-500">{sub}</p>}
    </div>
  );

  return (
    <section className="card space-y-3 border-sky-200 bg-sky-50/60 p-4 dark:border-sky-900 dark:bg-sky-950/30" aria-label="Rollover">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">
          {onBook ? (
            <button type="button" className="hover:underline" onClick={() => onBook(r.book)}>
              {r.book} rollover ›
            </button>
          ) : (
            `${r.book} rollover`
          )}
        </h2>
        <p className="text-sm text-stone-500">{v.finished ? "Finished" : v.expired ? `Ended ${prettyDateYear(r.ends_on, api.today)}` : `${v.daysLeft} day${v.daysLeft === 1 ? "" : "s"} left · ends ${prettyDateYear(r.ends_on, api.today)}`}</p>
      </div>
      <div>
        <div className="h-3 overflow-hidden rounded-full bg-white dark:bg-stone-800" role="progressbar" aria-valuenow={v.pct} aria-valuemin={0} aria-valuemax={100} aria-label="Rollover done">
          <div className="h-full rounded-full bg-sky-600" style={{ width: `${Math.min(100, v.pct)}%` }} />
        </div>
        <p className="mt-1.5 text-sm" role="status">
          <span className="tnum font-semibold">{usd(v.done)}</span> of {usd(r.total)} bet ({v.pct}%) · <span className="tnum font-semibold">{usd(v.left)}</span> left
        </p>
      </div>

      {v.finished ? (
        <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400">Done. Check the app shows it finished, then tap Mark done.</p>
      ) : v.expired ? (
        <p className="text-sm text-amber-700 dark:text-amber-400">The deadline passed with {usd(v.left)} left. Check the app, then mark it done or let it go.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            {tile("Pace", `${usd(v.perDay)}/day`, perDayUnits != null ? `${perDayUnits} unit${perDayUnits === 1 ? "" : "s"}` : "to finish on time")}
            {v.safeBet != null && v.betsLeft != null
              ? tile("Bet size", usd(v.safeBet), `about ${v.betsLeft} bets${v.betsPerDay != null ? `, ${v.betsPerDay}/day` : ""}`)
              : tile("Likely cost", usd(v.cost), "on average")}
          </div>
          {v.notWorthIt && <p className="text-sm font-medium text-amber-700 dark:text-amber-400">Finishing likely costs more than the {usd(r.bonus_amount!)} it unlocks. Letting it go is a fair choice.</p>}
          {perDayUnits != null && perDayUnits > 5 && (
            <p className="text-sm font-medium text-amber-700 dark:text-amber-400">That pace is well past your usual size. Don&apos;t chase it: missing a rollover costs the bonus, not your bankroll.</p>
          )}
          {v.pendingStake > 0 && <p className="text-sm text-stone-500">Up to {usd(v.pendingStake)} in open picks counts once they settle (a win counts what you bet or won, whichever is less).</p>}
          {v.shortWins > 0 && (
            <p className="text-sm text-stone-500">
              {v.shortWins} winning favorite{v.shortWins === 1 ? "" : "s"} counted {usd(v.shortBy)} less than the bet: a win only counts what it won when that&apos;s less than the bet.
            </p>
          )}
          <details className="text-sm">
            <summary className="cursor-pointer font-medium text-sky-800 dark:text-sky-300">Worth finishing? How to do it cheaply</summary>
            <ul className="mt-2 space-y-1.5 text-stone-600 dark:text-stone-400">
              <li>
                Likely cost to finish: about <span className="tnum font-semibold">{usd(v.cost)}</span> on average ({Math.round(HOLD * 1000) / 10}% of what&apos;s left, at −110 lines). Any one week can swing a lot more either way.
              </li>
              {v.walkAway != null && v.finishAbout != null && (
                <li>
                  Stop now: take out about <span className="tnum font-semibold">{usd(v.walkAway)}</span> (the bonus goes). Finish: about{" "}
                  <span className="tnum font-semibold">{usd(v.finishAbout)}</span> on average
                  {v.finishAbout > v.walkAway ? `, so finishing is worth about ${usd(v.finishAbout - v.walkAway)} more if you keep bets small.` : ". Stopping comes out ahead."}
                </li>
              )}
              {v.safeBet != null && <li>Bet size is 5% of the {usd(v.balance!)} balance. Bigger bets finish sooner but a bad run can empty the balance before you&apos;re done.</li>}
              <li>Straight bets at the shortest odds that still count{r.min_odds != null ? ` (${r.min_odds > 0 ? "+" : ""}${r.min_odds} here)` : ""}, on main lines: spreads, totals, moneylines in big games.</li>
              <li>Skip parlays and props for this: the book keeps a bigger cut of each one.</li>
              <li>Keep each bet at your normal size, even if it takes the whole time.</li>
            </ul>
          </details>
        </>
      )}
      {v.skipped.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-stone-500">Didn&apos;t count ({v.skipped.length})</summary>
          <ul className="mt-1 space-y-0.5 text-stone-500">
            {v.skipped.map(({ pick, why }) => (
              <li key={pick.id}>
                {pick.pick} · {usd(pick.stake)} · {why}
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="flex flex-wrap items-center gap-x-1 gap-y-2">
        <button type="button" className="btn-outline bg-white px-3 text-sm dark:bg-stone-900" onClick={() => setUpd(true)}>
          Update from the app
        </button>
        <button type="button" className="btn-ghost px-2 text-sm" onClick={() => setEdit(r)}>
          Edit
        </button>
        <button type="button" className="btn-ghost px-2 text-sm" onClick={() => void close("done")}>
          Mark done
        </button>
        {!v.finished && (
          <button type="button" className="btn-ghost px-2 text-sm" onClick={() => void close("dropped")}>
            Let it go
          </button>
        )}
      </div>
      <Err msg={err} />
      {edit && <RolloverSheet api={api} initial={edit} onClose={() => setEdit(null)} />}
      {upd && <UpdateSheet api={api} r={r} doneNow={v.done} onClose={() => setUpd(false)} />}
    </section>
  );
}

/** Setup entry: start tracking a rollover. */
export function RolloverStart({ onStart }: { onStart: () => void }) {
  return (
    <div className="card space-y-2 p-4">
      <h2 className="font-semibold">Rollover</h2>
      <p className="text-sm text-stone-500">A bonus you have to bet through before you can take it out. Tracks what&apos;s left, the pace and the bet size. Counts settled picks at that app with your own balance (not free bets).</p>
      <button type="button" className="btn-outline" onClick={onStart}>
        + Track a rollover
      </button>
    </div>
  );
}

/** "40%" or "800" → dollars done of the total. */
const doneFrom = (s: string, total: number | null) => {
  const t = s.trim();
  if (!t) return 0;
  if (t.endsWith("%")) {
    const pct = Number(t.slice(0, -1));
    return total == null || Number.isNaN(pct) || pct < 0 || pct > 100 ? null : Math.round(total * pct) / 100;
  }
  return moneyOrNull(t);
};

export function RolloverSheet({ api, initial, onClose }: { api: SportsApi; initial: Partial<Rollover>; onClose: () => void }) {
  const [f, setF] = useState({
    book: initial.book ?? "",
    total: initial.total != null ? String(initial.total) : "",
    done: initial.id ? "" : "",
    ends_on: initial.ends_on ?? "",
    min_odds: initial.min_odds != null ? String(initial.min_odds) : "",
    parlays_count: initial.parlays_count ?? true,
    bonus_amount: initial.bonus_amount != null ? String(initial.bonus_amount) : "",
    locked_cash: initial.locked_cash != null ? String(initial.locked_cash) : "",
    note: initial.note ?? "",
  });
  const [err, setErr] = useState<string | null>(null);
  const set = (k: "book" | "total" | "done" | "ends_on" | "min_odds" | "bonus_amount" | "locked_cash" | "note") => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    const total = moneyOrNull(f.total);
    if (!f.book.trim()) return setErr("Which app?");
    if (!total || total <= 0) return setErr("Add the full amount you have to bet.");
    if (!f.ends_on) return setErr("Add when it runs out.");
    const odds = f.min_odds.trim() ? Number(f.min_odds.replace(/^\+/, "")) : null;
    if (odds != null && (Number.isNaN(odds) || Math.abs(odds) < 100)) return setErr("Minimum odds look like -200.");
    const row = {
      book: f.book.trim().slice(0, 40),
      total,
      ends_on: f.ends_on,
      min_odds: odds == null ? null : Math.round(odds),
      parlays_count: f.parlays_count,
      bonus_amount: moneyOrNull(f.bonus_amount),
      locked_cash: moneyOrNull(f.locked_cash),
      note: f.note.trim().slice(0, 300) || null,
    };
    let e: string | null;
    if (initial.id) e = await api.run((sb) => sb.from("sports_rollovers").update(row).eq("id", initial.id!));
    else {
      const done = doneFrom(f.done, total);
      if (done == null || done < 0 || done > total) return setErr("Done so far: an amount like 800, or a percent like 40%.");
      e = await api.run((sb) => sb.from("sports_rollovers").insert({ ...row, done_before: done, counted_from: new Date().toISOString(), user_id: api.userId }));
    }
    if (e) return setErr(e);
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={initial.id ? "Edit rollover" : "Track a rollover"}>
      <div className="space-y-3">
        <p className="text-sm text-stone-500">From the promo&apos;s terms in the app: how much you have to bet, by when, and which bets count.</p>
        <div className="grid grid-cols-2 gap-3">
          <label className="col-span-2 text-sm">
            <span className="mb-1 block font-medium">Sportsbook</span>
            <input className="input" value={f.book} onChange={set("book")} placeholder="The app's name, as you log it on picks" />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Total to bet</span>
            <input className="input" inputMode="decimal" value={f.total} onChange={set("total")} placeholder="$" />
          </label>
          {!initial.id && (
            <label className="text-sm">
              <span className="mb-1 block font-medium">Done so far</span>
              <input className="input" value={f.done} onChange={set("done")} placeholder="$ or 40%" />
            </label>
          )}
          <label className="text-sm">
            <span className="mb-1 block font-medium">Runs out</span>
            <input className="input" type="date" value={f.ends_on} onChange={set("ends_on")} aria-label="Runs out" />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Shortest odds that count</span>
            <input className="input" inputMode="numeric" value={f.min_odds} onChange={set("min_odds")} placeholder="-200, or blank for any" />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Bonus funds</span>
            <input className="input" inputMode="decimal" value={f.bonus_amount} onChange={set("bonus_amount")} placeholder="$ (optional)" />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Locked funds (yours)</span>
            <input className="input" inputMode="decimal" value={f.locked_cash} onChange={set("locked_cash")} placeholder="$ (optional)" />
          </label>
          <p className="col-span-2 -mt-1 text-xs text-stone-500">From the app&apos;s balance: bonus funds go if you stop; locked funds are your money to take out if you stop. With both, it compares stopping with finishing.</p>
          <label className="col-span-2 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={f.parlays_count} onChange={(e) => setF({ ...f, parlays_count: e.target.checked })} />
            Parlays count toward it
          </label>
          <label className="col-span-2 text-sm">
            <span className="mb-1 block font-medium">Note</span>
            <input className="input" value={f.note} onChange={set("note")} maxLength={300} />
          </label>
        </div>
        <Err msg={err} />
        <div className="flex justify-end">
          <button type="button" className="btn-primary" onClick={() => void save()}>
            Save
          </button>
        </div>
      </div>
    </Sheet>
  );
}

/** Match what the app shows: sets "done so far", and only bets logged after this count on top. */
function UpdateSheet({ api, r, doneNow, onClose }: { api: SportsApi; r: Rollover; doneNow: number; onClose: () => void }) {
  const [v, setV] = useState("");
  const [bonus, setBonus] = useState(r.bonus_amount != null ? String(r.bonus_amount) : "");
  const [locked, setLocked] = useState(r.locked_cash != null ? String(r.locked_cash) : "");
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    const done = v.trim() ? doneFrom(v, r.total) : doneNow;
    if (done == null || done < 0 || done > r.total) return setErr("An amount like 1500, or a percent like 60%.");
    const e = await api.run((sb) =>
      sb
        .from("sports_rollovers")
        .update({ done_before: done, counted_from: new Date().toISOString(), bonus_amount: moneyOrNull(bonus), locked_cash: moneyOrNull(locked) })
        .eq("id", r.id),
    );
    if (e) return setErr(e);
    // Both balances known: log the book's balance too, so In the books stays current.
    const b = moneyOrNull(bonus);
    const l = moneyOrNull(locked);
    if (api.booksReady && b != null && l != null) {
      const fields = { user_id: api.userId, book: r.book, balance: Math.round((b + l) * 100) / 100, as_of: api.today, ...(api.sportsbooksReady ? { bonus: b } : {}) };
      const e2 = await api.run((sb) => sb.from("sports_balances").insert(fields));
      if (e2) return setErr(e2);
    }
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title="Update from the app">
      <div className="space-y-3">
        <p className="text-sm text-stone-500">
          Here it&apos;s {usd(doneNow)} of {usd(r.total)}. Type what {r.book} shows as done; bets you log after this count on top. With both balances filled in, {r.book}&apos;s balance updates too.
        </p>
        <input className="input" value={v} onChange={(e) => setV(e.target.value)} placeholder="$ or %" aria-label="Done so far in the app" autoFocus />
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm">
            <span className="mb-1 block font-medium">Bonus funds</span>
            <input className="input" inputMode="decimal" value={bonus} onChange={(e) => setBonus(e.target.value)} placeholder="$" />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Locked funds</span>
            <input className="input" inputMode="decimal" value={locked} onChange={(e) => setLocked(e.target.value)} placeholder="$" />
          </label>
        </div>
        <Err msg={err} />
        <div className="flex justify-end">
          <button type="button" className="btn-primary" onClick={() => void save()}>
            Save
          </button>
        </div>
      </div>
    </Sheet>
  );
}

export function BankrollCard({ api }: { api: SportsApi }) {
  const u = useUnit(api);
  const [open, setOpen] = useState(false);
  const [v, setV] = useState("");
  const [pct, setPct] = useState(String(api.settings?.unit_pct ?? 1));
  const [err, setErr] = useState<string | null>(null);
  if (!api.rolloverReady) return null;
  const views = api.booksReady ? bookViews(api.balances, api.picks, api.moves, api.books).filter((b) => !b.hidden) : [];
  const books = api.booksReady ? totalInBooks(views) : null;
  // What you owe on tabs is spoken for: it comes off. What they owe you counts once they pay.
  const tabs = tabTotals(views, api.today);
  const inBooks = books == null ? null : r2(books - tabs.owe);
  const typed = moneyOrNull(v);
  const save = async () => {
    const amt = moneyOrNull(v);
    if (amt == null || amt < 0) return setErr("Type an amount like 500.");
    const e = await api.run((sb) =>
      sb.from("sports_settings").upsert({ user_id: api.userId, bankroll: amt, bankroll_since: new Date().toISOString(), unit_pct: Number(pct), updated_at: new Date().toISOString() }, { onConflict: "user_id" }),
    );
    if (e) return setErr(e);
    setOpen(false);
    setV("");
  };
  const form = (
    <div className="flex flex-wrap items-end gap-2">
      <label className="text-sm">
        <span className="mb-1 block font-medium">Bankroll</span>
        <input className="input w-32!" inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} placeholder="$" aria-label="Bankroll" />
      </label>
      <label className="text-sm">
        <span className="mb-1 block font-medium">Unit</span>
        <select className="input w-auto!" value={pct} onChange={(e) => setPct(e.target.value)} aria-label="Unit size">
          {["0.5", "1", "2", "3"].map((p) => (
            <option key={p} value={p}>
              {p}% of bankroll
            </option>
          ))}
        </select>
      </label>
      <button type="button" className="btn-primary" onClick={() => void save()}>
        Save
      </button>
      {inBooks != null && inBooks > 0 && String(inBooks) !== v && (
        <button type="button" className="btn-ghost min-h-9 px-2 text-sm" onClick={() => setV(String(inBooks))}>
          Use {usd(inBooks)} in the books{tabs.owe ? `, less ${usd(tabs.owe)} owed on tabs` : ""}
        </button>
      )}
      {tabs.owe > 0 && typed != null && typed > tabs.owe && (
        <button type="button" className="btn-ghost min-h-9 px-2 text-sm" onClick={() => setV(String(r2(typed - tabs.owe)))}>
          Take off {usd(tabs.owe)} owed on tabs
        </button>
      )}
      {u && (
        <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>
          Cancel
        </button>
      )}
    </div>
  );
  return (
    <section className="card space-y-2 p-4" aria-label="Bankroll">
      {!u ? (
        <>
          <h2 className="font-semibold">Bankroll</h2>
          <p className="text-sm text-stone-500">Cash set aside for betting that you can afford to lose (a tab&apos;s limit isn&apos;t part of it). A unit is a small slice of it (1% is a common start), and every bet is a unit or two.</p>
          {form}
        </>
      ) : open ? (
        <>
          <p className="text-sm text-stone-500">Set it to what you have now. Your unit grows only when you do this.</p>
          {form}
        </>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-wide text-stone-500">Bankroll</p>
            <p className="tnum text-lg font-semibold">
              {usd(u.now)}{" "}
              <span className={`text-sm font-normal ${tone(u.now - u.start)}`}>
                ({u.now >= u.start ? "+" : "−"}
                {usd(Math.abs(u.now - u.start))} since you set {usd(u.start)})
              </span>
            </p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-stone-500">Unit</p>
            <p className="tnum text-lg font-semibold">
              {usd(u.unit)} <span className="text-sm font-normal text-stone-500">({u.pct}%)</span>
            </p>
          </div>
          <button
            type="button"
            className="btn-ghost text-sm"
            onClick={() => {
              setV(String(u.now));
              setOpen(true);
            }}
          >
            Reset
          </button>
          {(tabs.owe > 0 || tabs.owed > 0) && (
            <p className="basis-full text-sm text-stone-500" aria-label="Tabs and your bankroll">
              {tabs.owe > 0 && <>Keep {usd(tabs.owe)} of this to pay what you owe on tabs. </>}
              {tabs.owed > 0 && <>{usd(tabs.owed)} owed to you on tabs counts once they pay.</>}
            </p>
          )}
          {u.now < u.start * 0.5 && <p className="basis-full text-sm font-medium text-amber-700 dark:text-amber-400">Down more than half. A good point to stop and take a break.</p>}
        </div>
      )}
      <Err msg={err} />
    </section>
  );
}
