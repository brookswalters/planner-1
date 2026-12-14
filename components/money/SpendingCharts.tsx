"use client";
import { useState } from "react";
import { addMonths, budgetLines, incomeVsSpending, money, monthLabel, type Budget, type Txn } from "@/lib/money";

/**
 * The Finance Dashboard's two charts: spending vs budget for a month (one bar per category, the budget
 * as a tick, over-budget called out in words), and income vs spending by month (paired bars, legend,
 * values on hover/tap and in a table).
 */
export function SpendingCharts({ txns, budgets, today, onEditBudget }: { txns: Txn[]; budgets: Budget[]; today: string; onEditBudget: (b: Partial<Budget>) => void }) {
  const [ym, setYm] = useState(today.slice(0, 7));
  const lines = budgetLines(txns, budgets, ym);
  const totalBudget = budgets.reduce((s, b) => s + b.monthly, 0);
  const totalSpent = lines.reduce((s, l) => s + l.spent, 0);
  const scale = Math.max(1, ...lines.map((l) => Math.max(l.spent, l.budget ?? 0)));
  const byId = new Map(budgets.map((b) => [b.category, b]));

  return (
    <div className="space-y-4">
      <section className="card p-4" aria-labelledby="budget-h">
        <div className="mb-1 flex items-center justify-between gap-2">
          <h2 id="budget-h" className="font-semibold">
            Spending vs. budget
          </h2>
          <div className="flex items-center gap-1 text-sm">
            <button className="btn-ghost min-h-9 px-2" onClick={() => setYm(addMonths(ym, -1))} aria-label="Previous month">
              ‹
            </button>
            <span className="w-32 text-center">{monthLabel(ym)}</span>
            <button className="btn-ghost min-h-9 px-2" onClick={() => setYm(addMonths(ym, 1))} aria-label="Next month" disabled={ym >= today.slice(0, 7)}>
              ›
            </button>
          </div>
        </div>
        <p className="tnum mb-3 text-sm text-stone-500">
          {money(totalSpent, { cents: false })} spent{totalBudget ? ` of ${money(totalBudget, { cents: false })} budgeted` : ""}
        </p>
        {lines.length === 0 && <p className="text-sm text-stone-500">No spending this month yet.</p>}
        <ul className="space-y-2.5">
          {lines.map((l) => {
            const over = l.budget != null && l.spent > l.budget;
            return (
              <li key={l.category}>
                <button
                  className="block w-full text-left"
                  onClick={() => onEditBudget(byId.get(l.category) ?? { category: l.category })}
                  title={`${l.category}: ${money(l.spent)} spent${l.budget != null ? ` of ${money(l.budget)}` : ", no budget"}`}
                >
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="truncate">{l.category}</span>
                    <span className="tnum shrink-0">
                      <span className={over ? "font-semibold text-red-700 dark:text-red-400" : ""}>{money(l.spent, { cents: false })}</span>
                      <span className="text-stone-500">{l.budget != null ? ` / ${money(l.budget, { cents: false })}` : " · no budget"}</span>
                      {over && <span className="ml-1 text-xs font-semibold text-red-700 dark:text-red-400">▲ {money(l.spent - l.budget!, { cents: false })} over</span>}
                    </span>
                  </div>
                  <div className="relative mt-1 h-2.5 rounded-full bg-stone-100 dark:bg-stone-800">
                    <div
                      className={`absolute inset-y-0 left-0 rounded-full ${over ? "bg-red-600 dark:bg-red-500" : "bg-[#257de0] dark:bg-[#338ced]"}`}
                      style={{ width: `${(l.spent / scale) * 100}%` }}
                    />
                    {l.budget != null && (
                      <div className="absolute -inset-y-0.5 w-0.5 bg-stone-900 dark:bg-stone-100" style={{ left: `calc(${(l.budget / scale) * 100}% - 1px)` }} aria-hidden />
                    )}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-xs text-stone-500">Bar = spent (refunds count against their category). Line = budget. Tap a category to set its budget.</p>
      </section>

      <IncomeVsSpending txns={txns} />
    </div>
  );
}

function IncomeVsSpending({ txns }: { txns: Txn[] }) {
  const flows = incomeVsSpending(txns, 6);
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const max = Math.max(1, ...flows.flatMap((f) => [f.income, f.spending]));
  const H = 140;
  const short = (ym: string) => monthLabel(ym).split(" ")[0].slice(0, 3);
  return (
    <section className="card p-4" aria-labelledby="flow-h">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 id="flow-h" className="font-semibold">
          Income vs. spending by month
        </h2>
        <button className="btn-ghost min-h-9 px-2 text-sm" onClick={() => setTable((t) => !t)}>
          {table ? "Chart" : "Table"}
        </button>
      </div>
      <div className="mb-2 flex gap-4 text-sm" aria-hidden>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#257de0] dark:bg-[#338ced]" /> Income
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#f47230] dark:bg-[#e76624]" /> Spending
        </span>
      </div>
      {flows.length === 0 ? (
        <p className="text-sm text-stone-500">Import transactions to see this.</p>
      ) : table ? (
        <table className="tnum w-full text-sm">
          <thead className="text-left text-stone-500">
            <tr>
              <th className="py-1 font-normal">Month</th>
              <th className="py-1 text-right font-normal">Income</th>
              <th className="py-1 text-right font-normal">Spending</th>
              <th className="py-1 text-right font-normal">Left over</th>
            </tr>
          </thead>
          <tbody>
            {flows.map((f) => (
              <tr key={f.month} className="border-t border-stone-200 dark:border-stone-800">
                <td className="py-1.5">{monthLabel(f.month)}</td>
                <td className="py-1.5 text-right">{money(f.income, { cents: false })}</td>
                <td className="py-1.5 text-right">{money(f.spending, { cents: false })}</td>
                <td className="py-1.5 text-right">{money(f.income - f.spending, { cents: false })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="relative">
          <div className="flex items-end gap-3 border-b border-stone-300 dark:border-stone-700" style={{ height: H }} role="img" aria-label="Income and spending for each of the last months; use Table for the numbers">
            {flows.map((f, i) => (
              <div
                key={f.month}
                className="flex h-full flex-1 cursor-default items-end justify-center gap-[2px]"
                onPointerEnter={() => setHover(i)}
                onPointerDown={() => setHover(i)}
                onPointerLeave={() => setHover(null)}
              >
                <div className="w-full max-w-7 rounded-t bg-[#257de0] dark:bg-[#338ced]" style={{ height: `${(f.income / max) * 100}%` }} />
                <div className="w-full max-w-7 rounded-t bg-[#f47230] dark:bg-[#e76624]" style={{ height: `${(f.spending / max) * 100}%` }} />
              </div>
            ))}
          </div>
          <div className="mt-1 flex gap-3 text-xs text-stone-500">
            {flows.map((f) => (
              <span key={f.month} className="flex-1 text-center">
                {short(f.month)}
              </span>
            ))}
          </div>
          {hover !== null && flows[hover] && (
            <div
              className="pointer-events-none absolute top-0 rounded-lg bg-stone-900 px-2 py-1 text-xs text-white shadow dark:bg-white dark:text-stone-900"
              style={{ left: `${((hover + 0.5) / flows.length) * 100}%`, transform: `translateX(${hover >= flows.length / 2 ? "-100%" : "0"})` }}
              role="status"
            >
              <div className="font-semibold">{monthLabel(flows[hover].month)}</div>
              <div>Income {money(flows[hover].income, { cents: false })}</div>
              <div>Spending {money(flows[hover].spending, { cents: false })}</div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
