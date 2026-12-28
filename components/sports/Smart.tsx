"use client";
// Picks: this week, where you win and lose, the closing line, and promos. Picks page only; owner-only; never sent to Claude.
import { useState } from "react";
import { Sheet } from "@/components/Sheet";
import { tabStatus, type BookView } from "@/lib/books";
import { tabLine } from "./Books";
import { clvSummary, daysLeft, livePromos, PROMO_KINDS, SMALL, weekCheck, whereYouWin, type Group, type Promo } from "@/lib/picks-smart";
import { pointsSummary } from "@/lib/cbb-link";
import type { PickRow } from "@/lib/sports";
import { prettyDateYear } from "@/lib/time";
import { Err, moneyOrNull, plusMinus, tone, usd } from "./parts";
import type { SportsApi } from "./useSports";

const pct = (n: number | null) => (n == null ? "—" : `${n > 0 ? "+" : ""}${n}%`);

/** This week so far, and what needs doing: expiring promos, books not updated in a week. */
export function WeekCard({ api, picks, views, unit, onBook, onPromos }: { api: SportsApi; picks: PickRow[]; views: BookView[]; unit: number | null; onBook: (b: string) => void; onPromos: () => void }) {
  const w = weekCheck({ picks, today: api.today, unit, promos: api.promos, books: views });
  return (
    <section className="card space-y-2 p-4" aria-label="This week">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">This week</h2>
        <p className="text-xs text-stone-500">{w.from === api.today ? "started today" : `since ${prettyDateYear(w.from, api.today)}`}</p>
      </div>
      {w.count ? (
        <p className="tnum text-sm">
          <span className={`text-lg font-semibold ${tone(w.net)}`}>{plusMinus(w.net)}</span>
          {w.units != null && <span className="text-stone-500"> ({w.units > 0 ? "+" : ""}{w.units} units)</span>}
          <span className="text-stone-500">
            {" "}
            · {w.won}-{w.lost} · last week {plusMinus(w.lastNet)}
          </span>
        </p>
      ) : (
        <p className="text-sm text-stone-500">No picks yet this week. Last week: {plusMinus(w.lastNet)}.</p>
      )}
      {w.worst && w.worst.lost >= 2 && (
        <p className="text-sm text-stone-500">
          Most of the damage: <span className="font-medium text-stone-700 dark:text-stone-300">{w.worst.label}</span> ({w.worst.won}-{w.worst.lost}, {plusMinus(w.worst.net)})
        </p>
      )}
      {views
        .filter((v) => v.tab && !v.hidden)
        .map((v) => ({ v, t: tabStatus(v, api.today) }))
        .filter(({ t }) => t.action !== "carry")
        .map(({ v, t }) => (
          <button key={v.book} type="button" className="block text-left text-sm font-medium text-amber-700 hover:underline dark:text-amber-400" onClick={() => onBook(v.book)}>
            {v.book} tab · {tabLine(t)} ›
          </button>
        ))}
      {w.expiring.length > 0 && (
        <button type="button" className="block text-left text-sm font-medium text-amber-700 hover:underline dark:text-amber-400" onClick={onPromos}>
          {w.expiring.length === 1 ? `${w.expiring[0].title} at ${w.expiring[0].book} expires ${whenLeft(w.expiring[0], api.today)}` : `${w.expiring.length} promos expire in the next 3 days`} ›
        </button>
      )}
      {w.stale.length > 0 && (
        <p className="text-sm text-stone-500">
          Balance not updated in a week:{" "}
          {w.stale.map((b, i) => (
            <span key={b}>
              {i ? ", " : ""}
              <button type="button" className="font-medium text-stone-700 hover:underline dark:text-stone-300" onClick={() => onBook(b)}>
                {b}
              </button>
            </span>
          ))}
        </p>
      )}
    </section>
  );
}

const whenLeft = (p: Promo, today: string) => {
  const d = daysLeft(p, today);
  return d == null ? "" : d <= 0 ? "today" : d === 1 ? "tomorrow" : `in ${d} days`;
};

function Row({ r }: { r: Group }) {
  return (
    <li className="flex items-baseline justify-between gap-2 py-2">
      <span className="min-w-0 truncate">
        {r.label}
        {r.small && <span className="ml-1 text-xs text-stone-400" title={`Fewer than ${SMALL} picks: too few to say much`}>· few</span>}
      </span>
      <span className="tnum flex shrink-0 items-baseline gap-3">
        <span className="text-stone-500">
          {r.won}-{r.lost}
        </span>
        <span className="w-12 whitespace-nowrap text-right text-xs text-stone-500">{pct(r.roi)}</span>
        <span className={`min-w-16 whitespace-nowrap text-right font-medium ${tone(r.net)}`}>{plusMinus(r.net)}</span>
      </span>
    </li>
  );
}

/** Where you win and lose: by kind of bet, sport, price and live, with the biggest leaks first. */
export function WhereYouWin({ picks }: { picks: PickRow[] }) {
  const w = whereYouWin(picks);
  if (!w.sections.length) return null;
  return (
    <section className="card space-y-3 p-4 text-sm" aria-label="Where you win and lose">
      <h2 className="font-semibold">Where you win and lose</h2>
      {(w.leaks.length > 0 || w.strengths.length > 0) && (
        <div className="space-y-1 rounded-xl bg-stone-50 p-3 dark:bg-stone-800/60">
          {w.leaks.map((r) => (
            <p key={r.section + r.label}>
              <span className="font-medium text-red-700 dark:text-red-400">Leak:</span> {r.label} {r.won}-{r.lost}, <span className="tnum">{plusMinus(r.net)}</span>
            </p>
          ))}
          {w.strengths.map((r) => (
            <p key={r.section + r.label}>
              <span className="font-medium text-emerald-700 dark:text-emerald-400">Working:</span> {r.label} {r.won}-{r.lost}, <span className="tnum">{plusMinus(r.net)}</span>
            </p>
          ))}
        </div>
      )}
      {w.sections.map((s) => (
        <div key={s.title}>
          <p className="flex justify-between text-xs font-medium uppercase tracking-wide text-stone-500">
            <span>{s.title}</span>
            <span>record · return · net</span>
          </p>
          <ul className="divide-y divide-stone-100 dark:divide-stone-800">
            {s.rows.map((r) => (
              <Row key={r.label} r={r} />
            ))}
          </ul>
        </div>
      ))}
      <p className="text-xs text-stone-500">Return is on your own cash. &ldquo;Few&rdquo; means under {SMALL} picks: a hot or cold streak, not a pattern yet.</p>
    </section>
  );
}

/** Did you get a better price than the market's final number? The best sign of betting well, more than the record. */
export function ClosingLine({ picks }: { picks: PickRow[] }) {
  const c = clvSummary(picks);
  const n = pointsSummary(picks);
  return (
    <section className="card space-y-2 p-4 text-sm" aria-label="Closing line">
      <h2 className="font-semibold">Beat the closing line</h2>
      {c ? (
        <>
          <p>
            <span className={`tnum text-lg font-semibold ${tone(c.share - 50)}`}>{c.share}%</span> of {c.count} picks got a better price than the close{" "}
            <span className="tnum text-stone-500">
              (avg {c.avg > 0 ? "+" : ""}
              {c.avg} pts)
            </span>
          </p>
          {n && (
            <p>
              Spreads and totals: beat the closing number on{" "}
              <span className={`tnum font-semibold ${tone(n.share - 50)}`}>
                {n.beat} of {n.count}
              </span>{" "}
              <span className="tnum text-stone-500">
                (avg {n.avg > 0 ? "+" : ""}
                {n.avg} pts)
              </span>
            </p>
          )}
          <p className="text-xs text-stone-500">{c.share >= 55 ? "Beating the close this often is a real edge, even through a losing week." : c.share < 45 ? "Mostly getting worse prices than the close: bet earlier, or shop the line across books." : "About even with the market."}</p>
        </>
      ) : (
        <p className="text-stone-500">Add the closing odds on a pick (when the game starts) to see if you&apos;re getting good prices. Linked college basketball picks fill in by themselves. It shows skill sooner than wins and losses do.</p>
      )}
    </section>
  );
}

/** Bonus bets and boosts with expiry dates, so none go to waste. */
export function PromosTab({ api, onUse }: { api: SportsApi; onUse: (p: Promo) => void }) {
  const [edit, setEdit] = useState<Partial<Promo> | null>(null);
  const [old, setOld] = useState(false);
  const live = livePromos(api.promos, api.today);
  const past = api.promos.filter((p) => !live.includes(p));
  return (
    <section className="space-y-3" aria-label="Promos">
      <button type="button" className="btn-outline w-full" onClick={() => setEdit({ kind: "bonus_bet" })}>
        + Add a promo
      </button>
      {live.length ? (
        <ul className="space-y-2">
          {live.map((p) => {
            const d = daysLeft(p, api.today);
            return (
              <li key={p.id} className="card flex items-center gap-3 p-3">
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setEdit(p)} aria-label={`Edit ${p.title}`}>
                  <span className="block truncate font-medium">{p.title}</span>
                  <span className="block truncate text-sm text-stone-500">
                    {p.book} · {PROMO_KINDS.find((k) => k.id === p.kind)?.label}
                    {p.amount ? ` · ${usd(p.amount)}` : ""}
                  </span>
                  {d != null && <span className={`block text-xs ${d <= 2 ? "font-medium text-amber-700 dark:text-amber-400" : "text-stone-500"}`}>Expires {whenLeft(p, api.today)}</span>}
                </button>
                <button type="button" className="btn-primary min-h-9 shrink-0 px-3 text-sm" onClick={() => onUse(p)}>
                  Use it
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="card p-4 text-sm text-stone-500">No promos to use. Add bonus bets and boosts with their expiry so none go to waste.</p>
      )}
      {past.length > 0 && (
        <button type="button" className="btn-ghost text-sm text-stone-500" onClick={() => setOld(!old)}>
          {old ? "Hide used and expired" : `Used and expired (${past.length})`}
        </button>
      )}
      {old && (
        <ul className="divide-y divide-stone-100 text-sm dark:divide-stone-800">
          {past.map((p) => (
            <li key={p.id}>
              <button type="button" className="flex w-full justify-between gap-2 py-2 text-left text-stone-500" onClick={() => setEdit(p)}>
                <span className="truncate">
                  {p.title} · {p.book}
                </span>
                <span className="shrink-0">{p.used_on ? `used ${prettyDateYear(p.used_on, api.today)}` : "expired"}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {edit && <PromoSheet api={api} initial={edit} onClose={() => setEdit(null)} />}
    </section>
  );
}

function PromoSheet({ api, initial, onClose }: { api: SportsApi; initial: Partial<Promo>; onClose: () => void }) {
  const [f, setF] = useState({
    book: initial.book ?? "",
    kind: initial.kind ?? "bonus_bet",
    title: initial.title ?? "",
    amount: initial.amount != null ? String(initial.amount) : "",
    expires_on: initial.expires_on ?? "",
    used: !!initial.used_on,
    note: initial.note ?? "",
  });
  const [err, setErr] = useState<string | null>(null);
  const books = [...new Set([...api.books.map((b) => b.name), ...api.balances.map((b) => b.book)])];
  const save = async () => {
    if (!f.book.trim()) return setErr("Which sportsbook?");
    const amount = f.amount.trim() ? moneyOrNull(f.amount) : null;
    if (f.amount.trim() && (amount == null || amount < 0)) return setErr("Amount: a number like 25, or leave it empty.");
    const kindLabel = PROMO_KINDS.find((k) => k.id === f.kind)!.label;
    const title = f.title.trim() || (amount ? `${usd(amount)} ${kindLabel.toLowerCase()}` : kindLabel);
    const row = {
      book: f.book.trim().slice(0, 40),
      kind: f.kind,
      title: title.slice(0, 120),
      amount,
      expires_on: f.expires_on || null,
      used_on: f.used ? (initial.used_on ?? api.today) : null,
      note: f.note.trim() || null,
    };
    const e = await api.run((sb) => (initial.id ? sb.from("sports_promos").update(row).eq("id", initial.id) : sb.from("sports_promos").insert({ user_id: api.userId, ...row })));
    if (e) return setErr(e);
    onClose();
  };
  const del = async () => {
    if (!initial.id || !confirm("Delete this promo?")) return;
    const e = await api.run((sb) => sb.from("sports_promos").delete().eq("id", initial.id!));
    if (e) return setErr(e);
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={initial.id ? "Edit promo" : "Add a promo"}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm">
            <span className="mb-1 block font-medium">Sportsbook</span>
            <input className="input" value={f.book} onChange={(e) => setF({ ...f, book: e.target.value })} list="promo-books" maxLength={40} />
            <datalist id="promo-books">
              {books.map((b) => (
                <option key={b} value={b} />
              ))}
            </datalist>
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Kind</span>
            <select className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as Promo["kind"] })}>
              {PROMO_KINDS.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.label}
                </option>
              ))}
            </select>
          </label>
          <label className="col-span-2 text-sm">
            <span className="mb-1 block font-medium">What it is</span>
            <input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={120} placeholder="50% profit boost on any NBA bet" />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Amount (optional)</span>
            <input className="input" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} placeholder="$" />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Expires</span>
            <input className="input" type="date" value={f.expires_on} onChange={(e) => setF({ ...f, expires_on: e.target.value })} />
          </label>
          <label className="col-span-2 text-sm">
            <span className="mb-1 block font-medium">Note</span>
            <input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} maxLength={200} placeholder="Min odds, max bet, which sports…" />
          </label>
          {initial.id && (
            <label className="col-span-2 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={f.used} onChange={(e) => setF({ ...f, used: e.target.checked })} />
              Used
            </label>
          )}
        </div>
        <Err msg={err} />
        <div className="flex items-center justify-between gap-2">
          {initial.id ? (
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
