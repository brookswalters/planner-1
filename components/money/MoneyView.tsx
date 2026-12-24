"use client";
import { useMemo, useState } from "react";
import { useData } from "@/components/DataProvider";
import {
  ACCOUNT_KIND_LABEL,
  dayLabel,
  fillMonth,
  fillMonthOptions,
  forecastRows,
  forecastStats,
  isLiability,
  lowPoint,
  money,
  monthLabel,
  monthlyCost,
  netWorth,
  accountPayoff,
  billFinished,
  ordinal,
  planGroup,
  planEntries,
  rangeLabel,
  hasRange,
  variesSpread,
  VARIES_PLAN_LABEL,
  type VariesPlan,
  shortDay,
  signed,
  type Account,
  type Budget,
  type Entry,
  type MoneyGoal,
  type Recurring,
  type Txn,
  billDrift,
  type Drift,
} from "@/lib/money";
import { ForecastChart } from "./ForecastChart";
import { ImportSheet } from "./ImportSheet";
import { PaychecksTab } from "./Paychecks";
import { ChargeAlerts, UpToDate, YearlyBills } from "./Upkeep";
import { MoneySetup } from "./MoneySetup";
import { AccountSheet, BudgetSheet, EntrySheet, GoalSheet, RecurringSheet, TxnSheet, UpdateBalanceSheet, stopBill, applyDrift } from "./MoneySheets";
import { SpendingCharts } from "./SpendingCharts";
import { MerchantRules, Subscriptions } from "./Subscriptions";
import { useMoney, type MoneyApi } from "./useMoney";
import { BillsCheckup } from "./BillsCheckup";
import { PayoffTab } from "./Payoff";
import { WrapUpTab } from "./WrapUp";

type Tab = "forecast" | "paychecks" | "payoff" | "spending" | "wrapup" | "bills" | "accounts" | "goals";
const TABS: { id: Tab; label: string }[] = [
  { id: "forecast", label: "Forecast" },
  { id: "paychecks", label: "Paychecks" },
  { id: "payoff", label: "Payoff" },
  { id: "spending", label: "Spending" },
  { id: "wrapup", label: "Wrap-up" },
  { id: "bills", label: "Bills" },
  { id: "accounts", label: "Accounts" },
  { id: "goals", label: "Goals" },
];

/** Money: the Money Forecast app and the Finance Dashboard in one page. Private to whoever is signed in. */
export function MoneyView() {
  const api = useMoney();
  const { today } = useData();
  // Stay on setup through its optional import step, even once settings say it's set up.
  const [finishing, setFinishing] = useState(false);
  if (!api.loaded) return <p className="p-4 text-stone-500">Loading…</p>;
  if (!api.settings?.set_up_at || finishing) return <MoneySetup api={api} today={today} onImportStep={setFinishing} />;
  return <MoneyPage api={api} today={today} />;
}

function MoneyPage({ api, today }: { api: MoneyApi; today: string }) {
  // ?tab=spending (from the Today tile) opens that tab. This page only renders in the browser, after Money loads.
  const [tab, setTab] = useState<Tab>(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    return TABS.some((x) => x.id === t) ? (t as Tab) : "forecast";
  });
  const [updating, setUpdating] = useState(false);
  const start = api.checking?.balance ?? 0;
  const asOf = api.checking?.as_of ?? today;
  const cushion = api.settings?.cushion ?? 0;
  const plan: VariesPlan = (api.settings?.varies_plan as VariesPlan | undefined) ?? "high";
  const rows = useMemo(() => forecastRows(start, planEntries(api.entries, plan)), [start, api.entries, plan]);
  const spread = variesSpread(api.entries, plan);
  const low = lowPoint(start, asOf, rows);
  const gap = Math.round((low.bal - cushion) * 100) / 100;
  const stats = forecastStats(rows);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header className="flex items-end justify-between gap-3">
        <div>
          <h1 className="tnum text-4xl font-semibold tracking-tight">{money(start)}</h1>
          <p className="text-sm text-stone-500">in checking as of {dayLabel(asOf)}</p>
        </div>
        <button className="btn-ghost text-sm font-semibold" onClick={() => setUpdating(true)}>
          Update balance
        </button>
      </header>

      <div className="card p-2 sm:p-3">
        <ForecastChart start={start} asOf={asOf} cushion={cushion} rows={rows} />
      </div>
      <p aria-live="polite">
        {rows.length ? (
          gap >= 0 ? (
            <>
              Your lowest point is <b>{money(low.bal)}</b> on {dayLabel(low.date)}, which is {money(gap)} above your cushion.
            </>
          ) : (
            <>
              Your lowest point is <b className="text-red-700 dark:text-red-400">{money(low.bal)}</b> on {dayLabel(low.date)}, which is{" "}
              <b className="text-red-700 dark:text-red-400">{money(-gap)} below</b> your cushion.
            </>
          )
        ) : (
          "Add your bills, paychecks and card payments to see where your balance is headed."
        )}
      </p>
      {spread.count > 0 && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-stone-600 dark:text-stone-400" role="group" aria-label="Bills that vary">
          <span>
            {spread.count} bill{spread.count === 1 ? "" : "s"} that var{spread.count === 1 ? "ies" : "y"}, planned at the
          </span>
          <select
            className="input w-auto! py-1! text-sm"
            value={plan}
            aria-label="Plan bills that vary at"
            onChange={(e) => void api.run((sb) => sb.from("money_settings").update({ varies_plan: e.target.value }).eq("user_id", api.settings!.user_id))}
          >
            {(Object.keys(VARIES_PLAN_LABEL) as VariesPlan[]).map((k) => (
              <option key={k} value={k}>
                {VARIES_PLAN_LABEL[k].toLowerCase()}
              </option>
            ))}
          </select>
          <span className="basis-full sm:basis-auto">
            {plan !== "low" && spread.better > 0 ? `If they come in low you'd have ${money(spread.better)} more` : ""}
            {plan !== "low" && spread.better > 0 && plan !== "high" && spread.worse > 0 ? "; if high, " : ""}
            {plan !== "high" && spread.worse > 0 ? `${plan === "low" ? "If they come in high you'd have " : ""}${money(spread.worse)} less` : ""}.
          </span>
        </div>
      )}
      <dl className="grid grid-cols-3 gap-2 border-y border-stone-200 py-3 text-sm text-stone-500 dark:border-stone-800">
        <div>
          <dd className="tnum text-lg font-semibold text-stone-900 dark:text-stone-100">{stats.end ? money(stats.end.bal) : "—"}</dd>
          <dt>{stats.end ? `by ${shortDay(stats.end.on_date)}` : "ending"}</dt>
        </div>
        <div>
          <dd className="tnum text-lg font-semibold text-stone-900 dark:text-stone-100">{money(stats.toSavings)}</dd>
          <dt>to savings</dt>
        </div>
        <div>
          <dd className="tnum text-lg font-semibold text-stone-900 dark:text-stone-100">{stats.left}</dd>
          <dt>still to clear</dt>
        </div>
      </dl>

      <UpToDate api={api} today={today} onBalance={() => setUpdating(true)} onAccounts={() => setTab("accounts")} />

      <nav className="-mx-1 flex gap-1 overflow-x-auto px-1" role="tablist" aria-label="Money sections">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-medium ${tab === t.id ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "text-stone-500"}`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {tab === "forecast" && <ForecastTab api={api} rows={rows} asOf={asOf} cushion={cushion} today={today} />}
      {tab === "paychecks" && <PaychecksTab rows={rows} start={start} asOf={asOf} cushion={cushion} />}
      {tab === "payoff" && <PayoffTab api={api} today={today} onAccounts={() => setTab("accounts")} />}
      {tab === "spending" && <SpendingTab api={api} today={today} />}
      {tab === "wrapup" && <WrapUpTab api={api} today={today} />}
      {tab === "bills" && <BillsTab api={api} asOf={asOf} today={today} />}
      {tab === "accounts" && <AccountsTab api={api} />}
      {tab === "goals" && <GoalsTab api={api} />}

      <UpdateBalanceSheet api={api} open={updating} today={today} onClose={() => setUpdating(false)} />
    </div>
  );
}

const Tick = () => (
  <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={3} aria-hidden>
    <path d="M3 8.5l3.2 3L13 4.5" />
  </svg>
);

const KEEP = "money-drift-keep";
const keyOf = (d: Drift) => `${d.entry.id}|${d.remove ?? JSON.stringify(d.patch)}`;

/** Forecast payments that don't match their bill anymore (renamed, new amount or day, stopped): fix them here. */
function OutOfStep({ api, today }: { api: MoneyApi; today: string }) {
  const [kept, setKept] = useState<string[]>(() => {
    try {
      return typeof window === "undefined" ? [] : JSON.parse(localStorage.getItem(KEEP) ?? "[]");
    } catch {
      return [];
    }
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const drift = billDrift(api.recurring, api.entries, today).filter((d) => !kept.includes(keyOf(d)));
  if (!drift.length) return null;
  const keep = (d: Drift) => {
    const next = [...kept, keyOf(d)].slice(-200);
    localStorage.setItem(KEEP, JSON.stringify(next));
    setKept(next);
  };
  const fix = async (list: Drift[]) => {
    setBusy(true);
    setErr(await applyDrift(api, list));
    setBusy(false);
  };
  return (
    <div className="card my-3 space-y-2 border-amber-300 p-4 dark:border-amber-700" role="region" aria-label="Out of step with your bills">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">
          {drift.length} {drift.length === 1 ? "payment doesn't" : "payments don't"} match your bills
        </h3>
        <button className="btn-primary" disabled={busy} onClick={() => void fix(drift)}>
          {busy ? "Fixing…" : drift.length === 1 ? "Fix it" : `Fix all ${drift.length}`}
        </button>
      </div>
      <p className="text-sm text-stone-500">These were added before the bill changed. Fixing updates them to match, or takes them off if the bill stopped.</p>
      <ul className="text-sm">
        {drift.map((d) => (
          <li key={d.entry.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-stone-200 py-2 dark:border-stone-800">
            <span className="min-w-0 flex-1 basis-48">
              <b className="font-medium">{d.entry.name}</b> · {dayLabel(d.entry.on_date)}
              <span className="block text-stone-500">{d.remove ? `Take off: ${d.remove}` : d.changes.join(" · ") || "Update to match the bill"}</span>
            </span>
            <button className="btn-outline py-1!" disabled={busy} onClick={() => void fix([d])} aria-label={`Fix ${d.entry.name} on ${dayLabel(d.entry.on_date)}`}>
              {d.remove ? "Take off" : "Update"}
            </button>
            <button className="btn-ghost py-1!" onClick={() => keep(d)} aria-label={`Keep ${d.entry.name} on ${dayLabel(d.entry.on_date)} as is`}>
              Keep as is
            </button>
          </li>
        ))}
      </ul>
      {err && <p className="text-sm text-red-700">{err}</p>}
    </div>
  );
}

function ForecastTab({
  api,
  rows,
  asOf,
  cushion,
  today,
}: {
  api: MoneyApi;
  rows: ReturnType<typeof forecastRows>;
  asOf: string;
  cushion: number;
  today: string;
}) {
  const [edit, setEdit] = useState<Partial<Entry> | null>(null);
  const toggle = (e: Entry) =>
    api.run((sb) =>
      sb
        .from("money_entries")
        .update({ done: !e.done, cleared_on: e.done ? null : today })
        .eq("id", e.id),
    );
  return (
    <section aria-label="Forecast">
      <OutOfStep api={api} today={today} />
      {rows.length === 0 && <p className="py-6 text-stone-500">Nothing scheduled yet. Add an entry, or fill in a month from Bills.</p>}
      <ul>
        {rows.map((r, i) => {
          const head = i === 0 || rows[i - 1].on_date.slice(0, 7) !== r.on_date.slice(0, 7) ? r.on_date.slice(0, 7) : null;
          return (
            <li key={r.id}>
              {head && <h3 className="mt-5 mb-1 font-semibold">{monthLabel(head)}</h3>}
              <div className="grid grid-cols-[2.75rem_1fr_auto] items-center gap-2 border-b border-stone-200 py-2 dark:border-stone-800">
                <button
                  className="-my-2 -ml-2 grid h-11 w-11 place-items-center"
                  aria-pressed={r.done}
                  aria-label={`Mark ${r.name} cleared`}
                  onClick={() => (r.estimated && r.amount_high != null && !r.done ? setEdit(r) : toggle(r))}
                >
                  <span
                    className={`grid h-6 w-6 place-items-center rounded-md border-[1.5px] ${r.done ? "border-stone-900 bg-stone-900 text-white dark:border-white dark:bg-white dark:text-stone-900" : "border-stone-400"}`}
                  >
                    {r.done && <Tick />}
                  </span>
                </button>
                <button className="min-w-0 text-left" onClick={() => setEdit(r)}>
                  <div className={`font-medium [overflow-wrap:anywhere] ${r.done ? "text-stone-400 line-through" : ""}`}>{r.name}</div>
                  <div className="text-sm text-stone-500">
                    {dayLabel(r.on_date)}
                    {r.note ? `, ${r.note}` : ""}
                    {r.estimated && r.amount_high != null ? (
                      <span className="text-amber-700 dark:text-amber-400"> · Estimate {rangeLabel(r.amount_low, r.amount_high)}, enter amount</span>
                    ) : (
                      r.kind === "card" && r.amount === 0 && <span className="text-red-700 dark:text-red-400"> Enter amount</span>
                    )}
                  </div>
                </button>
                <button className="text-right" onClick={() => setEdit(r)}>
                  <div
                    className={`tnum font-semibold ${r.done ? "text-stone-400" : r.amount > 0 ? "text-emerald-700 dark:text-emerald-400" : r.kind === "savings" ? "text-blue-700 dark:text-blue-400" : ""}`}
                  >
                    {r.estimated && r.amount_high != null && !r.done ? "≈ " : ""}
                    {signed(r.amount)}
                  </div>
                  <div className={`tnum text-sm ${r.bal < cushion ? "font-semibold text-red-700 dark:text-red-400" : "text-stone-500"}`}>
                    {money(r.bal)}
                  </div>
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <button className="btn-primary mt-4" onClick={() => setEdit({})}>
        Add entry
      </button>
      <EntrySheet api={api} entry={edit?.id ? (api.entries.find((x) => x.id === edit.id) ?? edit) : edit} defaultDate={today > asOf ? today : asOf} onClose={() => setEdit(null)} />
    </section>
  );
}

function SpendingTab({ api, today }: { api: MoneyApi; today: string }) {
  const [txn, setTxn] = useState<Partial<Txn> | null>(null);
  const [budget, setBudget] = useState<Partial<Budget> | null>(null);
  const [importing, setImporting] = useState(false);
  const [q, setQ] = useState("");
  const [rules, setRules] = useState(false);
  const [shown, setShown] = useState(50);
  const list = api.txns.filter((t) => !q || `${t.description} ${t.category} ${t.account ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <section className="space-y-4" aria-label="Spending">
      <ChargeAlerts api={api} today={today} onOpen={setTxn} />
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary" onClick={() => setImporting(true)}>
          Import Rocket Money CSV
        </button>
        <button className="btn-outline" onClick={() => setTxn({})}>
          Add transaction
        </button>
        {api.merchants.length > 0 && (
          <button className="btn-ghost" onClick={() => setRules(true)}>
            Merchant rules ({api.merchants.length})
          </button>
        )}
      </div>
      <SpendingCharts txns={api.txns} budgets={api.budgets} today={today} onEditBudget={(b) => setBudget(b)} />

      <div className="card p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="font-semibold">Transactions</h2>
          <input
            className="input max-w-48! py-1.5! text-sm"
            type="search"
            placeholder="Search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search transactions"
          />
        </div>
        {list.length === 0 && <p className="text-sm text-stone-500">No transactions yet. Import a Rocket Money CSV or add one.</p>}
        <ul className="divide-y divide-stone-200 dark:divide-stone-800">
          {list.slice(0, shown).map((t) => (
            <li key={t.id}>
              <button className="flex w-full items-center gap-3 py-2 text-left" onClick={() => setTxn(t)}>
                <span className="w-14 shrink-0 text-sm text-stone-500">{shortDay(t.posted_on)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{t.description}</span>
                  <span className="block truncate text-xs text-stone-500">
                    {t.category}
                    {t.account ? ` · ${t.account}` : ""}
                  </span>
                </span>
                <span className={`tnum shrink-0 ${t.amount > 0 ? "text-emerald-700 dark:text-emerald-400" : ""}`}>{signed(t.amount)}</span>
              </button>
            </li>
          ))}
        </ul>
        {list.length > shown && (
          <button className="btn-ghost mt-2 text-sm" onClick={() => setShown((s) => s + 100)}>
            Show more ({list.length - shown})
          </button>
        )}
      </div>
      <TxnSheet api={api} txn={txn} today={today} onClose={() => setTxn(null)} />
      <BudgetSheet api={api} budget={budget} onClose={() => setBudget(null)} />
      <ImportSheet api={api} open={importing} onClose={() => setImporting(false)} />
      <MerchantRules api={api} open={rules} onClose={() => setRules(false)} />
    </section>
  );
}

function BillsTab({ api, asOf, today }: { api: MoneyApi; asOf: string; today: string }) {
  const [item, setItem] = useState<Partial<Recurring> | null>(null);
  const { opts, def } = fillMonthOptions(asOf, api.entries);
  const [ym, setYm] = useState(def);
  const [msg, setMsg] = useState<string | null>(null);
  const sorted = [...api.recurring].sort(
    (a, b) => Number(a.freq === "biweekly") - Number(b.freq === "biweekly") || (a.day ?? 0) - (b.day ?? 0),
  );
  const finished = sorted.filter((r) => billFinished(r, api.accounts, today));
  const going = sorted.filter((r) => !finished.includes(r));
  const bills = going.filter((r) => r.kind !== "income" && r.kind !== "savings" && r.freq !== "yearly");
  const pay = going.filter((r) => r.kind === "income" || r.kind === "savings");
  // yearly bills count as a twelfth a month
  const monthly = going.filter((r) => r.kind !== "income" && r.kind !== "savings").reduce((s, r) => s + monthlyCost(r), 0);
  const [busy, setBusy] = useState(false);
  const [stopErr, setStopErr] = useState<string | null>(null);
  const stop = async (list: Recurring[]) => {
    setBusy(true);
    setStopErr(null);
    for (const r of list) {
      const err = await stopBill(api, r, today);
      if (err) {
        setStopErr(err);
        break;
      }
    }
    setBusy(false);
  };
  const fill = async () => {
    const add = fillMonth(api.recurring, api.entries, ym, asOf);
    const err = add.length ? await api.run((sb) => sb.from("money_entries").insert(add)) : null;
    if (err) return setMsg(`Couldn't fill in ${monthLabel(ym)}: ${err}`);
    setMsg(
      add.length
        ? `Added ${add.length} bill${add.length === 1 ? "" : "s"} and paycheck${add.length === 1 ? "" : "s"} to ${monthLabel(ym)}'s forecast.`
        : `${monthLabel(ym)} is already filled in.`,
    );
  };
  const Row = ({ r, finishedRow }: { r: Recurring; finishedRow?: boolean }) => (
    <li className="flex items-center gap-2 border-b border-stone-200 dark:border-stone-800">
      <button className="flex min-w-0 flex-1 items-center gap-3 py-2.5 text-left" onClick={() => setItem(r)}>
        <span className="min-w-0 flex-1">
          <span className="block font-medium">
            {r.name}
            {r.autopay && (
              <span className="ml-2 rounded bg-blue-50 px-1.5 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                Autopay
              </span>
            )}
            {!r.in_forecast && (
              <span className="ml-2 rounded bg-stone-100 px-1.5 py-0.5 text-xs text-stone-600 dark:bg-stone-800 dark:text-stone-400">
                On a card
              </span>
            )}
          </span>
          <span className="block text-sm text-stone-500">
            {r.freq === "biweekly"
              ? `Every 2 weeks from ${shortDay(r.anchor!)}`
              : r.freq === "yearly"
                ? `Yearly on ${shortDay(r.anchor!)}`
                : `Monthly on the ${ordinal(r.day ?? 1)}`}
            {r.end_on ? `, ${r.end_on < today ? "ended" : "until"} ${shortDay(r.end_on)}` : ""}
            {r.category ? ` · ${r.category}` : ""}
            {r.share != null && r.share !== Math.abs(r.amount) ? ` · your share ${money(r.share)}` : ""}
          </span>
          {(() => {
            const a = api.accounts.find((x) => x.id === r.account_id && (x.kind === "plan" || x.kind === "loan"));
            if (finishedRow) return billFinished(r, api.accounts, today) === "paid" ? <span className="block text-sm text-emerald-700 dark:text-emerald-400">Paid off 🎉</span> : null;
            if (!a) return null;
            const shared = planGroup(api.recurring, a.id).bills.length > 1;
            const p = accountPayoff(api.recurring, a, today);
            const yr = (d: string) => `${shortDay(d)}${d.slice(0, 4) !== today.slice(0, 4) ? ` ${d.slice(0, 4)}` : ""}`;
            return (
              <>
                <span className="block text-sm text-stone-600 dark:text-stone-400">
                  {a.balance > 0 ? `${money(a.balance)} left${shared ? ` on ${a.name} (shared)` : ""}` : "Paid off 🎉"}
                  {p ? ` · about ${p.payments} payment${p.payments === 1 ? "" : "s"}, done ${yr(p.last)}` : ""}
                </span>
                {p?.endsBefore && !shared && (
                  <span className="block text-sm text-amber-700 dark:text-amber-400">
                    Ends {yr(r.end_on!)}, before it&apos;s paid off. Check the balance or the end date.
                  </span>
                )}
              </>
            );
          })()}
        </span>
        <span
          className={`tnum shrink-0 font-semibold ${r.amount > 0 ? "text-emerald-700 dark:text-emerald-400" : r.kind === "savings" ? "text-blue-700 dark:text-blue-400" : ""}`}
        >
          {r.amount === 0 ? "Varies" : signed(r.amount)}
          {hasRange(r) && <span className="block text-xs font-normal text-stone-500">{rangeLabel(r.amount_low, r.amount_high)}</span>}
        </span>
      </button>
      {finishedRow && (
        <button className="btn-outline shrink-0 px-3! py-1.5! text-sm" disabled={busy} onClick={() => void stop([r])} aria-label={`Remove ${r.name}`}>
          Remove
        </button>
      )}
    </li>
  );
  return (
    <section className="space-y-4" aria-label="Bills">
      <BillsCheckup api={api} />
      <Subscriptions api={api} today={today} onAdd={setItem} />
      <YearlyBills api={api} today={today} onEdit={setItem} />
      <div className="card space-y-2 p-4">
        <p className="text-sm text-stone-500">
          Pick a month to drop all your regular bills and paychecks into the forecast. Anything already there is skipped.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <select
            className="input w-auto!"
            value={ym}
            onChange={(e) => {
              setYm(e.target.value);
              setMsg(null);
            }}
            aria-label="Month to fill in"
          >
            {opts.map((o) => (
              <option key={o} value={o}>
                {monthLabel(o)}
              </option>
            ))}
          </select>
          <button className="btn-primary" onClick={fill}>
            Fill in month
          </button>
          {msg && (
            <span className="text-sm text-stone-600 dark:text-stone-400" role="status">
              {msg}
            </span>
          )}
        </div>
      </div>
      <div>
        <div className="flex items-baseline justify-between">
          <h2 className="font-semibold">Bills &amp; subscriptions</h2>
          <span className="tnum text-sm text-stone-500">{money(monthly)} a month</span>
        </div>
        <ul>
          {bills.map((r) => (
            <Row key={r.id} r={r} />
          ))}
        </ul>
      </div>
      <div>
        <h2 className="font-semibold">Pay &amp; savings</h2>
        <ul>
          {pay.map((r) => (
            <Row key={r.id} r={r} />
          ))}
        </ul>
      </div>
      {finished.length > 0 && (
        <div aria-label="Finished bills" role="region">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-semibold">Finished</h2>
            {finished.length > 1 && (
              <button className="text-sm font-medium underline" disabled={busy} onClick={() => void stop(finished)}>
                Remove all {finished.length}
              </button>
            )}
          </div>
          <p className="text-sm text-stone-500">
            Past their end date or paid off. Remove takes them off this list and out of future months. What you&apos;ve paid stays in your
            history.
          </p>
          {stopErr && <p className="text-sm text-red-700 dark:text-red-400">{stopErr}</p>}
          <ul>
            {finished.map((r) => (
              <Row key={r.id} r={r} finishedRow />
            ))}
          </ul>
        </div>
      )}
      <button className="btn-primary" onClick={() => setItem({})}>
        Add bill or paycheck
      </button>
      <RecurringSheet api={api} item={item} asOf={asOf} onClose={() => setItem(null)} />
    </section>
  );
}

function AccountsTab({ api }: { api: MoneyApi }) {
  const [edit, setEdit] = useState<Partial<Account> | null>(null);
  const nw = netWorth(api.accounts);
  const groups: { label: string; list: Account[] }[] = [
    { label: "Cash", list: api.accounts.filter((a) => a.kind === "checking" || a.kind === "savings") },
    { label: "Owed", list: api.accounts.filter((a) => isLiability(a.kind)) },
    { label: "Other balances", list: api.accounts.filter((a) => a.kind === "betting" || a.kind === "other") },
  ];
  return (
    <section className="space-y-4" aria-label="Accounts">
      <p className="text-sm text-stone-500">
        What you still owe on each card and loan, and what you have. Update these when new charges post, then match the card payment in your
        forecast.
      </p>
      {groups.map(
        (g) =>
          g.list.length > 0 && (
            <div key={g.label}>
              <h2 className="font-semibold">{g.label}</h2>
              <ul>
                {g.list.map((a) => (
                  <li key={a.id}>
                    <button
                      className="flex w-full items-start gap-3 border-b border-stone-200 py-2.5 text-left dark:border-stone-800"
                      onClick={() => setEdit(a)}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{a.name}</span>
                        <span className="block text-sm text-stone-500">
                          {ACCOUNT_KIND_LABEL[a.kind]}
                          {a.due_day ? ` · due on the ${ordinal(a.due_day)}` : ""}
                          {a.apr != null ? ` · ${a.apr}% APR` : ""}
                          {a.promo_apr_ends ? ` until ${shortDay(a.promo_apr_ends)}` : ""}
                          {a.as_of ? ` · as of ${shortDay(a.as_of)}` : ""}
                        </span>
                        {a.note && <span className="mt-0.5 block text-sm text-stone-500 [overflow-wrap:anywhere]">{a.note}</span>}
                      </span>
                      <span className={`tnum shrink-0 font-semibold ${isLiability(a.kind) ? "text-red-700 dark:text-red-400" : ""}`}>
                        {money(a.balance)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ),
      )}
      <dl className="card grid grid-cols-3 gap-2 p-4 text-sm">
        <div>
          <dt className="text-stone-500">Have</dt>
          <dd className="tnum text-lg font-semibold">{money(nw.assets)}</dd>
        </div>
        <div>
          <dt className="text-stone-500">Owe</dt>
          <dd className="tnum text-lg font-semibold text-red-700 dark:text-red-400">{money(nw.owed)}</dd>
        </div>
        <div>
          <dt className="text-stone-500">Net</dt>
          <dd className="tnum text-lg font-semibold">{money(nw.net)}</dd>
        </div>
      </dl>
      <button className="btn-primary" onClick={() => setEdit({})}>
        Add account
      </button>
      <AccountSheet api={api} account={edit} onClose={() => setEdit(null)} />
    </section>
  );
}

function GoalsTab({ api }: { api: MoneyApi }) {
  const [edit, setEdit] = useState<Partial<MoneyGoal> | null>(null);
  return (
    <section className="space-y-3" aria-label="Savings goals">
      {api.goals.length === 0 && <p className="text-stone-500">No savings goals yet.</p>}
      {api.goals.map((g) => {
        const pct = g.target ? Math.min(100, Math.round((g.saved / g.target) * 100)) : null;
        return (
          <button key={g.id} className="card block w-full p-4 text-left" onClick={() => setEdit(g)}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-semibold">{g.name}</span>
              <span className="tnum text-sm text-stone-500">
                {money(g.saved)}
                {g.target ? ` of ${money(g.target)}` : ""}
              </span>
            </div>
            {pct !== null && (
              <div
                className="mt-2 h-2 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800"
                role="img"
                aria-label={`${pct}% of the way`}
              >
                <div className="h-full rounded-full bg-blue-600" style={{ width: `${pct}%` }} />
              </div>
            )}
            <div className="mt-1 text-sm text-stone-500">
              {g.per_paycheck ? `${money(g.per_paycheck)} every paycheck` : ""}
              {g.target_date ? `${g.per_paycheck ? " · " : ""}by ${shortDay(g.target_date)}` : ""}
              {!g.target && " · Add a target to see progress"}
            </div>
            {g.note && <div className="mt-1 text-sm text-stone-500">{g.note}</div>}
          </button>
        );
      })}
      <button className="btn-primary" onClick={() => setEdit({})}>
        Add savings goal
      </button>
      <GoalSheet api={api} goal={edit} onClose={() => setEdit(null)} />
    </section>
  );
}
