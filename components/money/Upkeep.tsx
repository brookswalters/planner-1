"use client";
// Keeping Money current: "Up to date?" (last import, balances), charges worth a look, and yearly bills.
import { useMemo, useState } from "react";
import { alertReason, findAlerts, freshness } from "@/lib/money-alerts";
import { isLiability, money, num, perPaycheck, shortDay, YEARLY_GOAL, yearlySetAside, type Recurring, type Txn } from "@/lib/money";
import { billName } from "@/lib/money-merchants";
import { ImportSheet } from "./ImportSheet";
import type { MoneyApi } from "./useMoney";

const cents = (n: number) => money(n, { cents: true });

/** Last import and balance ages, with what to do about the stale ones. */
export function UpToDate({ api, today, onBalance, onAccounts }: { api: MoneyApi; today: string; onBalance: () => void; onAccounts: () => void }) {
  const [importing, setImporting] = useState(false);
  const items = freshness(
    api.settings,
    api.txns,
    api.checking,
    api.accounts.filter((a) => isLiability(a.kind)),
    today,
    shortDay,
  );
  const stale = items.filter((i) => i.stale);
  const [flip, setFlip] = useState<boolean | null>(null); // shows right away, before the reload
  const remind = flip ?? api.settings?.import_remind !== false;
  const setRemind = async (on: boolean) => {
    setFlip(on);
    await api.run((sb) => sb.from("money_settings").update({ import_remind: on }).eq("user_id", api.settings!.user_id));
  };
  return (
    <section className={`card space-y-2 p-4 ${stale.length ? "border-amber-300 dark:border-amber-800" : ""}`} aria-label="Up to date?">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">{stale.length ? "Needs updating" : "Up to date"}</h2>
        {!stale.length && <span className="text-sm text-emerald-700 dark:text-emerald-400">✓ all current</span>}
      </div>
      <ul className="space-y-1.5 text-sm">
        {items.map((i) => (
          <li key={i.id} className="flex items-center gap-2">
            <span aria-hidden className={`w-4 shrink-0 ${i.stale ? "text-amber-600" : "text-emerald-600"}`}>
              {i.stale ? "●" : "✓"}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{i.label}</span>
              <span className="block text-stone-500">{i.detail}</span>
            </span>
            {i.stale && (
              <button
                className="btn-outline shrink-0 py-1! text-sm"
                onClick={i.id === "import" ? () => setImporting(true) : i.id === "checking" ? onBalance : onAccounts}
              >
                {i.id === "import" ? "Import" : i.id === "checking" ? "Update" : "Accounts"}
              </button>
            )}
          </li>
        ))}
      </ul>
      <label className="flex items-center gap-2 text-sm text-stone-500">
        <input type="checkbox" className="h-4 w-4" checked={remind} onChange={(e) => void setRemind(e.target.checked)} />
        Remind me when it&apos;s been a week since my last import
      </label>
      <ImportSheet api={api} open={importing} onClose={() => setImporting(false)} />
    </section>
  );
}

/** Recent charges that look off: higher than usual, maybe charged twice, or a big first charge somewhere new. */
export function ChargeAlerts({ api, today, onOpen }: { api: MoneyApi; today: string; onOpen: (t: Txn) => void }) {
  const alerts = useMemo(() => findAlerts(api.txns, today), [api.txns, today]);
  const [error, setError] = useState<string | null>(null);
  if (!alerts.length) return null;
  const ok = async (ids: string[]) => {
    const err = await api.run((sb) => sb.from("transactions").update({ alert_ok: true, alert: null }).in("id", ids));
    setError(err);
  };
  return (
    <section className="card space-y-2 border-amber-300 p-4 dark:border-amber-800" aria-label="Charges to check">
      <h2 className="font-semibold">
        Check {alerts.length === 1 ? "this charge" : `these ${alerts.length} charges`}
      </h2>
      <ul className="divide-y divide-stone-100 dark:divide-stone-800">
        {alerts.map((a) => (
          <li key={a.txn.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
            <button className="min-w-0 flex-1 text-left" onClick={() => onOpen(a.txn)} aria-label={`Open ${a.txn.description}`}>
              <span className="flex items-baseline justify-between gap-2">
                <span className="truncate font-medium">{billName(a.txn.description)}</span>
                <span className="tnum shrink-0 font-semibold">{cents(-num(a.txn.amount))}</span>
              </span>
              <span className="block text-sm text-stone-500">
                {shortDay(a.txn.posted_on)} · {alertReason(a, cents)}
                {a.txn.account ? ` · ${a.txn.account}` : ""}
              </span>
            </button>
            <button className="btn-ghost shrink-0" onClick={() => void ok([a.txn.id!])} aria-label={`${billName(a.txn.description)} on ${shortDay(a.txn.posted_on)} looks right`}>
              Looks right
            </button>
          </li>
        ))}
      </ul>
      <p className="text-xs text-stone-500">Tap one to fix its category or delete a double. Checked on your own device; nothing is sent anywhere.</p>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </section>
  );
}

/** Yearly bills and the monthly set-aside that covers them, kept in Goals. */
export function YearlyBills({ api, today, onEdit }: { api: MoneyApi; today: string; onEdit: (r: Partial<Recurring>) => void }) {
  const { lines, total, monthly } = yearlySetAside(api.recurring, today);
  const goal = api.goals.find((g) => g.name === YEARLY_GOAL);
  const per = perPaycheck(monthly, api.recurring);
  const paid = api.recurring.some((r) => r.active && r.kind === "income" && r.freq === "biweekly");
  const [msg, setMsg] = useState<string | null>(null);
  const inSync = goal && num(goal.target) === total && num(goal.per_paycheck) === per;
  const track = async () => {
    const row = { name: YEARLY_GOAL, kind: "save" as const, target: total, per_paycheck: per, note: "Set aside for yearly bills. Updates from the Bills tab." };
    const err = await api.run((sb) => (goal ? sb.from("money_goals").update(row).eq("id", goal.id) : sb.from("money_goals").insert({ ...row, saved: 0 })));
    setMsg(err ?? (goal ? "Goal updated." : "Added to Goals."));
  };
  return (
    <section className="card space-y-3 p-4" aria-label="Yearly bills">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">Yearly bills</h2>
        {lines.length > 0 && <span className="tnum text-sm text-stone-500">{money(total)} a year</span>}
      </div>
      {lines.length === 0 ? (
        <p className="text-sm text-stone-500">Add things you pay once a year (Prime, insurance, registration) so they never catch you off guard.</p>
      ) : (
        <>
          <p className="text-sm">
            Set aside <b className="tnum">{money(monthly, { cents: true })}</b> a month
            {paid && (
              <>
                {" "}
                (<span className="tnum">{money(per, { cents: true })}</span> a paycheck)
              </>
            )}{" "}
            to cover them.
          </p>
          <ul className="divide-y divide-stone-100 dark:divide-stone-800">
            {lines.map((l) => (
              <li key={l.bill.id}>
                <button className="flex w-full items-center gap-3 py-2 text-left" onClick={() => onEdit(l.bill)}>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{l.bill.name}</span>
                    <span className="block text-sm text-stone-500">
                      Next {shortDay(l.next)} · {l.months <= 2 ? "coming up soon" : `${money(l.monthly, { cents: true })} a month`}
                      {!l.bill.in_forecast ? " · on a card" : ""}
                    </span>
                  </span>
                  <span className="tnum shrink-0 font-semibold">{cents(l.amount)}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            {!inSync && (
              <button className="btn-outline" onClick={() => void track()}>
                {goal ? "Update the Yearly bills goal" : "Track it in Goals"}
              </button>
            )}
            {inSync && <span className="text-sm text-stone-500">✓ Tracked in Goals ({money(num(goal!.saved))} saved so far)</span>}
            {msg && <span className="text-sm text-stone-500" role="status">{msg}</span>}
          </div>
        </>
      )}
      <button className="btn-ghost text-sm" onClick={() => onEdit({ freq: "yearly", kind: "bill", anchor: today })}>
        + Add a yearly bill
      </button>
    </section>
  );
}
