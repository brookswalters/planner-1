"use client";
// League payouts: where you're at in each league, what's locked in, and league money you hold.
// Owner-only, never sent to Claude, not shown on any shared screen.
import { useState } from "react";
import { useData } from "@/components/DataProvider";
import { canStillWin, lockedIn, mostToSend, PLATFORMS, spare, stageLabel, type League, type Payout } from "@/lib/sports";
import { addDays } from "@/lib/time";
import { Err, moneyOrNull, tone, usd } from "./parts";
import type { SportsApi } from "./useSports";

const platformLabel = (p: League["platform"]) => PLATFORMS.find((x) => x.id === p)?.label ?? "Other";
export const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
const what = (p: Payout) => (p.place != null ? `${ordinal(p.place)} place` : (p.label ?? "Extra payment"));

/** One line per league: stage, locked in, can still win. Tapping a line goes to that league's card. */
export function WhereImAt({ api, leagues }: { api: SportsApi; leagues: League[] }) {
  const shown = leagues.filter((l) => l.stage || api.payouts.some((p) => p.league_id === l.id));
  if (!shown.length) return null;
  const total = shown.reduce((s, l) => s + (lockedIn(l, api.payouts) ?? 0), 0);
  const go = (id: string) => document.getElementById(`league-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  return (
    <section className="card space-y-2 p-4" aria-label="Where I'm at">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">Where I&apos;m at</h2>
        <p className="text-sm text-stone-500">
          Locked in <span className="tnum font-semibold text-stone-900 dark:text-stone-100">{usd(total)}</span>
        </p>
      </div>
      <ul className="divide-y divide-stone-100 dark:divide-stone-800">
        {shown.map((l) => {
          const lock = lockedIn(l, api.payouts);
          const most = canStillWin(l, api.payouts);
          return (
            <li key={l.id}>
              <button type="button" className="flex w-full flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2 text-left" onClick={() => go(l.id)} aria-label={`${l.name}: ${stageLabel(l.stage) ?? "no stage"}`}>
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <span className="font-medium">{l.name}</span> <span className="text-sm text-stone-500">· {platformLabel(l.platform)}</span>
                  <span className="block text-sm text-stone-600 dark:text-stone-400">{stageLabel(l.stage) ?? "Set where you're at"}</span>
                </span>
                <span className="tnum text-right text-sm">
                  {lock == null ? (
                    <span className="text-stone-500">—</span>
                  ) : (
                    <>
                      <span className="block">
                        {usd(lock)} <span className="text-stone-500">locked in</span>
                      </span>
                      {most != null && most > lock && <span className="block text-stone-500">up to {usd(most)}</span>}
                    </>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** League money you hold: what you have, the most you'd send out, and who still needs paying. */
export function MoneyHolding({ api, leagues }: { api: SportsApi; leagues: League[] }) {
  const { addTasks } = useData();
  const held = leagues.filter((l) => l.holds_money);
  const cashNow = api.settings?.league_cash ?? null;
  const [cash, setCash] = useState(cashNow == null ? "" : String(cashNow));
  const [err, setErr] = useState<string | null>(null);
  const [undo, setUndo] = useState<Payout | null>(null);
  const [taskOn, setTaskOn] = useState(addDays(api.today, 1));
  const [taskMsg, setTaskMsg] = useState<string | null>(null);
  if (!held.length) return null;

  const toSend = mostToSend(held, api.payouts);
  const left = spare(cashNow, toSend);
  const name = (id: string) => leagues.find((l) => l.id === id)?.name ?? "";
  const rows = api.payouts.filter((p) => held.some((l) => l.id === p.league_id) && !p.is_me);
  const unpaid = rows.filter((p) => !p.paid_on);
  const paid = rows.filter((p) => p.paid_on);

  const saveCash = async () => {
    const v = moneyOrNull(cash);
    if (cash.trim() && (v == null || v < 0)) return setErr("Type an amount like 850.");
    if (v === cashNow) return;
    setErr(await api.run((sb) => sb.from("sports_settings").upsert({ user_id: api.userId, league_cash: v, updated_at: new Date().toISOString() }, { onConflict: "user_id" })));
  };
  const markPaid = async (p: Payout, on: string | null) => {
    const e = await api.run((sb) => sb.from("fantasy_payouts").update({ paid_on: on }).eq("id", p.id));
    setErr(e);
    if (!e) setUndo(on ? p : null);
  };
  const addTask = async () => {
    // A plain personal task: no amounts or names in it, and personal tasks never go to Notion.
    const e = await addTasks([{ title: "Pay out fantasy leagues", area: "personal", priority: 2, duration_min: 30, plan_date: taskOn, start_at: null, due_at: null, notes: null }]);
    setTaskMsg(e ? e : `Added for ${new Date(taskOn + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })}.`);
  };

  return (
    <section className="card space-y-3 p-4" aria-label="Money I'm holding">
      <h2 className="font-semibold">Money I&apos;m holding</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm">
          <span className="mb-1 block text-stone-500">Holding, all leagues</span>
          <input
            className="input tnum"
            inputMode="decimal"
            value={cash}
            onChange={(e) => setCash(e.target.value)}
            onBlur={() => void saveCash()}
            onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
            placeholder="$"
            aria-label="League money I'm holding"
          />
        </label>
        <p className="text-sm">
          <span className="block text-stone-500">Most I&apos;d send out</span>
          <span className="tnum text-lg font-semibold">{usd(toSend)}</span>
        </p>
        <p className="text-sm" role="status">
          <span className="block text-stone-500">{left == null ? "Spare" : left < 0 ? "Short" : "Spare"}</span>
          <span className={`tnum text-lg font-semibold ${left == null ? "text-stone-400" : tone(left)}`}>{left == null ? "—" : usd(Math.abs(left))}</span>
        </p>
      </div>
      <p className="text-xs text-stone-500">The most you&apos;d send is every unpaid payout, less what you&apos;ve already locked in (that part stays with you).</p>

      {unpaid.length > 0 ? (
        <ul className="divide-y divide-stone-100 dark:divide-stone-800" aria-label="Still to pay">
          {unpaid.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <span className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">
                <span className="font-medium">{name(p.league_id)}</span> · {what(p)}
                {p.paid_to ? <span className="text-stone-500"> → {p.paid_to}</span> : null}
              </span>
              <span className="tnum text-sm font-semibold">{usd(p.amount)}</span>
              <button type="button" className="btn-outline text-sm" onClick={() => void markPaid(p, api.today)} aria-label={`Mark paid: ${name(p.league_id)} ${what(p)}`}>
                Mark paid
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-stone-500">Nothing left to pay out.</p>
      )}
      {undo && (
        <p className="flex items-center gap-2 text-sm">
          Marked {what(undo)} in {name(undo.league_id)} paid.
          <button type="button" className="btn-ghost text-sm underline" onClick={() => void markPaid(undo, null)}>
            Undo
          </button>
        </p>
      )}
      {paid.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-stone-500">Paid ({paid.length})</summary>
          <ul className="mt-1 space-y-1">
            {paid.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-3 text-stone-500">
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  ✓ {name(p.league_id)} · {what(p)}
                  {p.paid_to ? ` → ${p.paid_to}` : ""} · {usd(p.amount)}
                </span>
                <button type="button" className="btn-ghost text-xs" onClick={() => void markPaid(p, null)} aria-label={`Not paid: ${name(p.league_id)} ${what(p)}`}>
                  Not paid
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-stone-100 pt-3 dark:border-stone-800">
        <input className="input w-auto!" type="date" value={taskOn} onChange={(e) => setTaskOn(e.target.value)} aria-label="Payout task day" />
        <button type="button" className="btn-outline" onClick={() => void addTask()} disabled={!taskOn}>
          Add payout task
        </button>
        {taskMsg && (
          <span className="text-sm text-stone-500" role="status">
            {taskMsg}
          </span>
        )}
      </div>
      <Err msg={err} />
    </section>
  );
}

/** A payout row being edited in the league sheet. */
export type PayoutDraft = { id?: string; place: number | null; label: string; amount: string; paid_to: string; is_me: boolean; paid_on: string | null };

export const draftsOf = (rows: Payout[]): PayoutDraft[] => {
  const out: PayoutDraft[] = rows.map((p) => ({ id: p.id, place: p.place, label: p.label ?? "", amount: String(p.amount), paid_to: p.paid_to ?? "", is_me: p.is_me, paid_on: p.paid_on }));
  // Always offer 1st, 2nd and 3rd.
  for (const place of [1, 2, 3]) if (!out.some((d) => d.place === place)) out.push({ place, label: "", amount: "", paid_to: "", is_me: false, paid_on: null });
  return out.sort((a, b) => (a.place ?? 999) - (b.place ?? 999));
};

/** Save the sheet's payouts: blank amounts are removed, the rest updated or added. Returns an error or null. */
export async function savePayouts(api: SportsApi, leagueId: string, before: Payout[], drafts: PayoutDraft[]): Promise<string | null> {
  const keep = drafts.filter((d) => d.amount.trim() !== "");
  for (const d of keep) {
    const v = moneyOrNull(d.amount);
    if (v == null || v < 0) return `Check the amount for ${d.place != null ? ordinal(d.place) : d.label || "the extra payment"}.`;
    if (d.place == null && !d.label.trim()) return "Give the extra payment a short label, like “Last season's winner”.";
  }
  const places = keep.filter((d) => d.place != null).map((d) => d.place);
  if (new Set(places).size !== places.length) return "Two payouts have the same place.";
  const gone = before.filter((p) => !keep.some((d) => d.id === p.id)).map((p) => p.id);
  if (gone.length) {
    const { error } = await api.supabase.from("fantasy_payouts").delete().in("id", gone);
    if (error) return error.message;
  }
  for (const d of keep) {
    const row = {
      place: d.place,
      label: d.label.trim() ? d.label.trim().slice(0, 100) : null,
      amount: moneyOrNull(d.amount)!,
      paid_to: d.paid_to.trim() ? d.paid_to.trim().slice(0, 100) : null,
      is_me: d.is_me,
      paid_on: d.paid_on,
    };
    const { error } = d.id
      ? await api.supabase.from("fantasy_payouts").update(row).eq("id", d.id)
      : await api.supabase.from("fantasy_payouts").insert({ ...row, user_id: api.userId, league_id: leagueId });
    if (error) return error.message;
  }
  return null;
}
