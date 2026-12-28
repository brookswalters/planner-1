"use client";
// Picks: what you put on what, at what odds, and how it went. A monthly amount to stay under, if you want one.
import { useState } from "react";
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
  type Funding,
  type PickKind,
  type PickRow,
  type Result,
  type SlipShot,
} from "@/lib/sports";
import { shortDay } from "@/lib/money";
import { Err, H2, NetBars, ShotButton, fromLocalInput, moneyOrNull, plusMinus, toLocalInput, tone, usd } from "./parts";
import { PicksYear } from "./PicksYear";
import { activeRollover, BankrollCard, RolloverCard, useUnit } from "./Rollover";
import { notCounted, rolloverView, unitsOf, type LoggedPick } from "@/lib/rollover";
import type { SportsApi } from "./useSports";

const oddsText = (o: number | null) => (o == null ? "" : o > 0 ? `+${o}` : String(o));
const RESULT: Record<Result, string> = { pending: "Open", won: "Won", lost: "Lost", push: "Push", cashout: "Cashed out" };

export function PicksTab({ api }: { api: SportsApi }) {
  const ym = api.today.slice(0, 7);
  const year = api.today.slice(0, 4);
  const month = pickStats(api.picks, `${ym}-01`, `${ym}-31`);
  const ytd = pickStats(api.picks, `${year}-01-01`, `${year}-12-31`);
  const staked = stakedIn(api.picks, ym);
  const limit = api.settings?.pick_limit ?? null;
  const open = api.picks.filter((p) => p.result === "pending");
  const settled = api.picks.filter((p) => p.result !== "pending");
  const [editing, setEditing] = useState<Partial<PickRow> | null>(null);
  const [slips, setSlips] = useState<SlipShot[] | null>(null);
  const [more, setMore] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const settle = async (p: PickRow, result: Result) => {
    if (result === "cashout") return setEditing({ ...p, result });
    const payout = result === "won" ? (p.payout ?? wonPayout(p)) : result === "push" ? (p.funding === "bonus" ? 0 : p.stake) : null;
    const e = await api.run((sb) => sb.from("sports_picks").update({ result, payout }).eq("id", p.id));
    setErr(e);
  };

  return (
    <div className="space-y-4">
      <section className="card grid grid-cols-3 gap-2 p-4 text-center" aria-label="Picks summary">
        <div>
          <p className="text-xs uppercase tracking-wide text-stone-500">This month</p>
          <p className={`tnum text-xl font-semibold ${tone(month.net)}`}>{plusMinus(month.net)}</p>
          <p className="text-xs text-stone-500">
            {month.won}-{month.lost}
            {month.push ? `-${month.push}` : ""}
          </p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-wide text-stone-500">{year}</p>
          <p className={`tnum text-xl font-semibold ${tone(ytd.net)}`}>{plusMinus(ytd.net)}</p>
          <p className="text-xs text-stone-500">{ytd.roi != null ? `${ytd.roi > 0 ? "+" : ""}${ytd.roi}% on ${usd(ytd.staked)}` : "Nothing settled yet"}</p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-wide text-stone-500">Open</p>
          <p className="tnum text-xl font-semibold">{open.length}</p>
          <p className="text-xs text-stone-500">{usd(month.pendingStake || open.reduce((s, p) => s + p.stake, 0))} out</p>
        </div>
      </section>

      {(ytd.bonus.count > 0 || ytd.live.count > 0) && (
        <p className="text-sm text-stone-500" aria-label="Cash, bonus and live">
          {year}: your cash <span className={tone(ytd.cash.net)}>{plusMinus(ytd.cash.net)}</span> ({ytd.cash.won}-{ytd.cash.lost})
          {ytd.bonus.count > 0 && (
            <>
              {" "}
              · bonus bets <span className={tone(ytd.bonus.net)}>{plusMinus(ytd.bonus.net)}</span> ({ytd.bonus.won}-{ytd.bonus.lost})
            </>
          )}
          {ytd.live.count > 0 && (
            <>
              {" "}
              · live bets <span className={tone(ytd.live.net)}>{plusMinus(ytd.live.net)}</span> ({ytd.live.won}-{ytd.live.lost})
            </>
          )}
        </p>
      )}

      <RolloverCard api={api} />
      <BankrollCard api={api} />
      <Limit api={api} staked={staked} limit={limit} />
      {api.extras ? (
        <Bank api={api} />
      ) : (
        <p className="text-xs text-stone-500">
          To mark bonus bets and live bets and keep track of what you&apos;ve banked, run <code>supabase/migrations/20270202000000_picks_extras.sql</code> in Supabase.
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-primary" onClick={() => setEditing({ placed_on: api.today, kind: "straight", result: "pending" })}>
          + Add a pick
        </button>
        <ShotButton<{ slips: SlipShot[] }> mode="slips" label="📷 From slips" onRead={(o) => setSlips(o.slips)} />
      </div>
      <Err msg={err} />

      {open.length > 0 && (
        <section className="space-y-2">
          <H2>Open</H2>
          <ul className="card divide-y divide-stone-100 dark:divide-stone-800">
            {open.map((p) => (
              <li key={p.id} className="space-y-2 px-4 py-3">
                <button type="button" className="block w-full text-left" onClick={() => setEditing(p)} aria-label={`Edit ${p.pick}`}>
                  <span className="block font-medium">
                    {p.pick} <span className="text-stone-500">{oddsText(p.odds)}</span>
                    <Tags p={p} />
                  </span>
                  <span className="block text-sm text-stone-500">
                    {p.event} · {usd(p.stake)}
                    {p.odds != null ? ` to win ${usd(p.funding === "bonus" ? bonusWin(p.stake, p.odds) : (toWin(p.stake, p.odds) ?? 0) - p.stake)}` : ""}
                    {p.book ? ` · ${p.book}` : ""}
                  </span>
                </button>
                <div className="flex flex-wrap gap-2" role="group" aria-label={`Settle ${p.pick}`}>
                  {(["won", "lost", "push", "cashout"] as Result[]).map((r) => (
                    <button key={r} type="button" className="btn-outline min-h-9 px-3 text-sm" onClick={() => void settle(p, r)}>
                      {RESULT[r]}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {settled.length > 0 && (
        <section className="space-y-2">
          <H2>Last 6 months</H2>
          <div className="card p-4">
            <NetBars rows={netByMonth(api.picks, api.today)} label="Net by month" />
          </div>
          {ytd.bySport.length > 1 && (
            <p className="text-sm text-stone-500">
              {year} by sport:{" "}
              {ytd.bySport.map((b, i) => (
                <span key={b.sport}>
                  {i ? " · " : ""}
                  {b.sport} <span className={tone(b.net)}>{plusMinus(b.net)}</span>
                </span>
              ))}
            </p>
          )}
          <PicksYear api={api} />
          <H2>Settled</H2>
          <ul className="card divide-y divide-stone-100 dark:divide-stone-800">
            {settled.slice(0, more ? 200 : 15).map((p) => {
              const net = pickNet(p);
              return (
                <li key={p.id}>
                  <button type="button" className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left" onClick={() => setEditing(p)} aria-label={`Edit ${p.pick}`}>
                    <span className="min-w-0">
                      <span className="block truncate">
                        {p.pick} <span className="text-stone-500">{oddsText(p.odds)}</span>
                        <Tags p={p} />
                      </span>
                      <span className="block truncate text-sm text-stone-500">
                        {shortDay(p.placed_on)} · {p.event} · {RESULT[p.result]}
                      </span>
                    </span>
                    <span className={`tnum shrink-0 font-medium ${tone(net)}`}>{plusMinus(net)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {settled.length > 15 && !more && (
            <button type="button" className="btn-ghost text-sm" onClick={() => setMore(true)}>
              Show all {settled.length}
            </button>
          )}
        </section>
      )}

      {editing && <PickSheet api={api} initial={editing} onClose={() => setEditing(null)} />}
      {slips && <SlipsSheet api={api} slips={slips} onClose={() => setSlips(null)} />}
    </div>
  );
}

function Tags({ p }: { p: Pick<PickRow, "funding" | "live"> }) {
  return (
    <>
      {p.funding === "bonus" && <span className="ml-1.5 rounded bg-sky-100 px-1.5 py-0.5 text-xs font-medium text-sky-800 dark:bg-sky-900/50 dark:text-sky-200">Bonus</span>}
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

function Limit({ api, staked, limit }: { api: SportsApi; staked: number; limit: number | null }) {
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState(limit != null ? String(limit) : "");
  const save = async () => {
    const amt = moneyOrNull(v);
    await api.run((sb) => sb.from("sports_settings").upsert({ user_id: api.userId, pick_limit: amt, updated_at: new Date().toISOString() }, { onConflict: "user_id" }));
    setEdit(false);
  };
  if (edit)
    return (
      <form
        className="card flex flex-wrap items-end gap-2 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className="flex-1 text-sm">
          <span className="mb-1 block font-medium">Monthly amount for picks</span>
          <input className="input" inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} placeholder="Leave empty for none" autoFocus />
        </label>
        <button className="btn-primary">Save</button>
      </form>
    );
  if (limit == null)
    return (
      <button type="button" className="btn-ghost text-sm" onClick={() => setEdit(true)}>
        Set a monthly amount for picks
      </button>
    );
  const pct = limit ? Math.min(100, (staked / limit) * 100) : 100;
  const over = staked > limit;
  return (
    <section className="card space-y-2 p-4" aria-label="Monthly amount">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm">
          <span className="tnum font-medium">{usd(staked)}</span> of {usd(limit)} put in this month
        </p>
        <button type="button" className="btn-ghost text-sm" onClick={() => setEdit(true)}>
          Change
        </button>
      </div>
      <div className="h-2 rounded-full bg-stone-100 dark:bg-stone-800">
        <div className={`h-2 rounded-full ${over ? "bg-red-600" : pct > 80 ? "bg-amber-500" : "bg-emerald-600"}`} style={{ width: `${pct}%` }} />
      </div>
      {over && <p className="text-sm font-medium text-red-700 dark:text-red-400">{usd(staked - limit)} over the amount you set.</p>}
    </section>
  );
}

function PickSheet({ api, initial, onClose }: { api: SportsApi; initial: Partial<PickRow>; onClose: () => void }) {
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
  });
  const [err, setErr] = useState<string | null>(null);
  const set = (k: Exclude<keyof typeof f, "live">) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const bonus = f.funding === "bonus";
  const odds = f.odds.trim() ? Number(f.odds.replace(/^\+/, "")) : null;
  const stake = moneyOrNull(f.stake);
  const win = stake && odds != null && Math.abs(odds) >= 100 ? (bonus ? bonusWin(stake, odds) : toWin(stake, odds)) : null;
  const u = useUnit(api);
  const ro = activeRollover(api);
  const roBook = ro && f.book.trim() && (f.book.trim().toLowerCase().includes(ro.book.toLowerCase()) || ro.book.toLowerCase().includes(f.book.trim().toLowerCase()));
  const roWhy = ro && roBook ? notCounted(ro, { kind: f.kind, odds, funding: f.funding, result: f.result } as PickRow) : null;
  // A bet toward the rollover is sized against the rollover's balance; anything else against your unit.
  const roSize = ro && roBook && !roWhy ? rolloverView(ro, api.picks as LoggedPick[], api.today).safeBet : null;
  const units = u && stake && !bonus && roSize == null ? unitsOf(stake, u.unit) : null;
  const save = async () => {
    if (!f.event.trim() || !f.pick.trim()) return setErr("Add the game and your pick.");
    if (!stake || stake <= 0) return setErr("Add how much you put in.");
    if (odds != null && (Number.isNaN(odds) || Math.abs(odds) < 100)) return setErr("Odds look like +150 or -110.");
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
    };
    const e = await api.run((sb) => (initial.id ? sb.from("sports_picks").update(row).eq("id", initial.id) : sb.from("sports_picks").insert({ ...row, user_id: api.userId })));
    if (e) return setErr(e);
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
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <label className="col-span-2 text-sm">
            <span className="mb-1 block font-medium">Game or event</span>
            <input className="input" value={f.event} onChange={set("event")} placeholder="Chiefs vs Bills" />
          </label>
          <label className="col-span-2 text-sm">
            <span className="mb-1 block font-medium">Pick</span>
            <input className="input" value={f.pick} onChange={set("pick")} placeholder="Chiefs -3.5" />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Odds</span>
            <input className="input" inputMode="numeric" value={f.odds} onChange={set("odds")} placeholder="-110" />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Put in</span>
            <input className="input" inputMode="decimal" value={f.stake} onChange={set("stake")} placeholder="$" />
          </label>
          {win != null && stake && (
            <p className="col-span-2 -mt-1 text-sm text-stone-500">
              {bonus ? `Pays ${usd(win)} if it hits (a bonus stake doesn't come back).` : `Pays ${usd(win)} if it hits (${usd(win - stake)} profit).`}
            </p>
          )}
          {units != null && units > 1 && (
            <p className={`col-span-2 -mt-1 text-sm ${units > 3 ? "font-medium text-amber-700 dark:text-amber-400" : "text-stone-500"}`} role="note">
              That&apos;s {units} units (your unit is {usd(u!.unit)}).{units > 3 ? " Bigger than you planned to bet." : ""}
            </p>
          )}
          {ro && roBook && (
            <p className="col-span-2 -mt-1 text-sm text-stone-500" role="note">
              {roWhy ? `Won't count toward your ${ro.book} rollover: ${roWhy}.` : `Counts toward your ${ro.book} rollover once it settles.`}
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
                  <option value="bonus">Bonus / free bet</option>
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
              {PICK_KINDS.map((k) => (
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
            <span className="mb-1 block font-medium">App</span>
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
