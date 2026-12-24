"use client";
import { useState } from "react";
import { STRATEGIES, debtList, monthName, simulate, spanLabel, type Strategy } from "@/lib/debt";
import { money } from "@/lib/money";
import type { MoneyApi } from "./useMoney";

const EXTRA = "money-payoff-extra";
const STRAT = "money-payoff-strategy";
const read = (k: string) => (typeof window === "undefined" ? null : localStorage.getItem(k));

/** Money → Payoff: when each card, plan and loan is paid off, and what extra a month does. Private, never sent to Claude. */
export function PayoffTab({ api, today, onAccounts }: { api: MoneyApi; today: string; onAccounts: () => void }) {
  const [extraText, setExtraText] = useState(() => read(EXTRA) ?? "0");
  const [strategy, setStrategy] = useState<Strategy>(() => (STRATEGIES.some((s) => s.id === read(STRAT)) ? (read(STRAT) as Strategy) : "avalanche"));
  const debts = debtList(api.accounts, api.recurring);
  const extra = Math.max(0, Number(extraText.replace(/[$,\s]/g, "")) || 0);
  const setExtra = (v: string) => {
    setExtraText(v);
    localStorage.setItem(EXTRA, v);
  };
  const pick = (s: Strategy) => {
    setStrategy(s);
    localStorage.setItem(STRAT, s);
  };

  if (!debts.length)
    return (
      <section aria-label="Debt payoff" className="space-y-2 py-4">
        <p className="text-stone-500">No cards, payment plans or loans with a balance.</p>
        <button className="btn-outline" onClick={onAccounts}>
          Add one under Accounts
        </button>
      </section>
    );

  const results = Object.fromEntries(STRATEGIES.map((s) => [s.id, simulate(debts, extra, s.id, today)])) as Record<Strategy, ReturnType<typeof simulate>>;
  const r = results[strategy];
  const base = results.as_is;
  const total = debts.reduce((s, d) => s + d.balance, 0);
  const perMonth = debts.reduce((s, d) => s + d.payment, 0);
  const noApr = debts.filter((d) => d.apr == null);
  const never = r.order.filter((o) => !o.month);
  const endYm = (months: number) => {
    const [y, m] = today.slice(0, 7).split("-").map(Number);
    const t = y * 12 + (m - 1) + months - 1;
    return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
  };

  return (
    <section aria-label="Debt payoff" className="space-y-5 py-2">
      <div role="status" className="card space-y-1 p-4">
        {r.months != null ? (
          <>
            <p className="text-lg font-semibold">
              Debt-free by {monthName(endYm(r.months))} <span className="font-normal text-stone-500">({spanLabel(r.months)})</span>
            </p>
            <p className="text-sm text-stone-600 dark:text-stone-400">
              {money(total)} owed · {money(r.interest)} in interest along the way
              {strategy !== "as_is" && base.months != null && base.months > r.months && (
                <>
                  {" "}
                  · <b className="font-semibold text-emerald-700 dark:text-emerald-400">{spanLabel(base.months - r.months)} sooner</b> and{" "}
                  {money(Math.max(0, base.interest - r.interest))} less interest than just the payments
                </>
              )}
            </p>
          </>
        ) : (
          <p className="font-semibold text-red-700 dark:text-red-400">At these payments, {never.map((o) => o.name).join(", ")} never gets paid off: the interest is more than the payment.</p>
        )}
      </div>

      <div className="space-y-2">
        <label className="block text-sm">
          <span className="font-medium">Extra each month</span>
          <span className="block text-stone-500">On top of the {money(perMonth)} you already pay. It goes to one debt at a time.</span>
          <input className="input tnum mt-1 w-40!" inputMode="decimal" value={extraText} onChange={(e) => setExtra(e.target.value)} aria-label="Extra each month" />
        </label>
        <div className="flex flex-wrap gap-2">
          {[0, 50, 100, 250, 500].map((v) => (
            <button key={v} className={`rounded-full border px-3 py-1 text-sm ${extra === v ? "border-stone-900 dark:border-white" : "border-stone-300 text-stone-500 dark:border-stone-700"}`} onClick={() => setExtra(String(v))}>
              {v ? `+$${v}` : "None"}
            </button>
          ))}
        </div>
      </div>

      <fieldset className="space-y-2">
        <legend className="mb-1 font-medium">Which debt gets the extra</legend>
        {STRATEGIES.map((s) => {
          const x = results[s.id];
          return (
            <label key={s.id} className={`card flex cursor-pointer items-start gap-3 p-3 ${strategy === s.id ? "ring-2 ring-stone-900 dark:ring-white" : ""}`}>
              <input type="radio" name="strategy" className="mt-1" checked={strategy === s.id} onChange={() => pick(s.id)} />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{s.label}</span>
                <span className="block text-sm text-stone-500">{s.why}</span>
              </span>
              <span className="tnum shrink-0 text-right text-sm">
                {x.months != null ? monthName(endYm(x.months)) : "Never"}
                <span className="block text-stone-500">{money(x.interest)} interest</span>
              </span>
            </label>
          );
        })}
      </fieldset>

      <div>
        <h3 className="mb-1 font-medium">Paid off in this order</h3>
        <ol className="space-y-0">
          {r.order.map((o, i) => {
            const d = debts.find((x) => x.id === o.id)!;
            return (
              <li key={o.id} className="flex items-start gap-3 border-b border-stone-200 py-2 dark:border-stone-800">
                <span className="tnum w-5 shrink-0 text-stone-400">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium [overflow-wrap:anywhere]">{o.name}</span>
                  <span className="block text-sm text-stone-500">
                    {money(d.balance)} · {d.apr == null ? "APR not set" : `${d.apr}% APR`} · {money(d.payment)}/mo{d.estimated ? " (estimated minimum)" : ""}
                  </span>
                </span>
                <span className={`tnum shrink-0 text-right text-sm ${o.month ? "" : "font-semibold text-red-700 dark:text-red-400"}`}>
                  {o.month ? monthName(o.month) : "Never"}
                  {o.interest > 0 && <span className="block text-stone-500">{money(o.interest)} interest</span>}
                </span>
              </li>
            );
          })}
        </ol>
      </div>

      {(noApr.length > 0 || debts.some((d) => d.estimated)) && (
        <p className="text-sm text-amber-700 dark:text-amber-400">
          {noApr.length > 0 && <>No APR on {noApr.map((d) => d.name).join(", ")}, so it counts as 0% interest. </>}
          {debts.some((d) => d.estimated) && <>A debt with no payment bill uses an estimated minimum (1% plus interest, at least $25). </>}
          <button className="underline" onClick={onAccounts}>
            Fix in Accounts
          </button>
        </p>
      )}
      <p className="text-xs text-stone-500">An estimate: it assumes no new charges and the same rates. Payments come from the bills linked to each account.</p>
    </section>
  );
}
