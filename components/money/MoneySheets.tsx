"use client";
import { prettyDateYear, todayCT } from "@/lib/time";
import { useState, type ReactNode } from "react";
import { Sheet } from "@/components/Sheet";
import {
  ACCOUNT_KIND_LABEL,
  KIND_LABEL,
  NOT_SPENDING,
  isLiability,
  money,
  monthlyCost,
  num,
  payoff,
  rangeLabel,
  type Account,
  type AccountKind,
  type Budget,
  type Entry,
  type EntryKind,
  type MoneyGoal,
  type Recurring,
  type Txn,
  billDrift,
  type Drift,
} from "@/lib/money";
import { billName, merchantKey, sameMerchant } from "@/lib/money-merchants";
import type { MoneyApi } from "./useMoney";

const parseAmt = (v: string) => Math.abs(parseFloat(v.replace(/[$,\s]/g, ""))) || 0;
const orNull = (v: string) => (v.trim() ? v.trim() : null);
const orNum = (v: string) => (v.trim() === "" ? null : Number(v.replace(/[$,\s]/g, "")));

export function Field({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-sm text-stone-500">{label}</span>
      {children}
    </label>
  );
}

function Dir({ inflow, onChange }: { inflow: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex rounded-xl bg-stone-100 p-0.5 dark:bg-stone-800" role="radiogroup" aria-label="Direction">
      {[false, true].map((v) => (
        <button
          key={String(v)}
          type="button"
          role="radio"
          aria-checked={inflow === v}
          onClick={() => onChange(v)}
          className={`min-h-10 flex-1 rounded-lg text-sm ${inflow === v ? "bg-white font-semibold shadow-sm dark:bg-stone-950" : "text-stone-500"}`}
        >
          {v ? "Money in" : "Money out"}
        </button>
      ))}
    </div>
  );
}

/**
 * Stop a bill or paycheck: it leaves Bills, its unpaid payments after today leave the forecast (with their
 * open Pay tasks), and a paid-off plan that nothing else pays goes from Accounts. Paid ones stay.
 */
/** Bring forecast payments in line with their bills: update the ones that changed, remove the ones that shouldn't be there. */
export async function applyDrift(api: MoneyApi, drift: Drift[]): Promise<string | null> {
  if (!drift.length) return null;
  const gone = drift.filter((d) => d.remove).map((d) => d.entry.id);
  return api.run(async (sb) => {
    if (gone.length) {
      const { error } = await sb.from("money_entries").delete().in("id", gone);
      if (error) return { error };
    }
    const res = await Promise.all(drift.filter((d) => !d.remove).map((d) => sb.from("money_entries").update(d.patch).eq("id", d.entry.id)));
    return { error: res.find((r) => r.error)?.error ?? null };
  });
}

export async function stopBill(api: MoneyApi, r: Pick<Recurring, "id" | "account_id">, today: string): Promise<string | null> {
  const sb = api.supabase;
  const { data: future, error: e1 } = await sb
    .from("money_entries")
    .select("id")
    .eq("recurring_id", r.id)
    .eq("done", false)
    .eq("settled", false)
    .gt("on_date", today);
  if (e1) return e1.message;
  const ids = (future ?? []).map((e: { id: string }) => e.id);
  if (ids.length) {
    const { error: e2 } = await sb.from("tasks").delete().in("money_entry_id", ids).neq("status", "done");
    if (e2) return e2.message;
    const { error: e3 } = await sb.from("money_entries").delete().in("id", ids);
    if (e3) return e3.message;
  }
  const { error: e4 } = await sb.from("money_recurring").update({ active: false }).eq("id", r.id);
  if (e4) return e4.message;
  const a = r.account_id ? api.accounts.find((x) => x.id === r.account_id) : null;
  const others = api.recurring.some((x) => x.id !== r.id && x.active && x.account_id === a?.id);
  if (a && (a.kind === "plan" || a.kind === "loan") && num(a.balance) <= 0 && !others) {
    const { error: e5 } = await sb.from("accounts").update({ archived: true }).eq("id", a.id);
    if (e5) return e5.message;
  }
  await api.reload();
  return null;
}

function Actions({
  onDelete,
  onCancel,
  saveLabel,
  busy,
  error,
  deleteLabel = "Delete",
}: {
  onDelete?: () => void;
  onCancel: () => void;
  saveLabel: string;
  busy?: boolean;
  error?: string | null;
  deleteLabel?: string;
}) {
  return (
    <>
      {error && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
      <div className="flex items-center gap-2 pt-1">
        {onDelete && (
          <button type="button" className="btn-ghost text-red-600" onClick={onDelete}>
            {deleteLabel}
          </button>
        )}
        <button type="button" className="btn-outline ml-auto" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn-primary" disabled={busy}>
          {saveLabel}
        </button>
      </div>
    </>
  );
}

const KIND_OPTS = Object.entries(KIND_LABEL) as [EntryKind, string][];

// ---- forecast entry ----------------------------------------------------------------------------

export function EntrySheet({ api, entry, defaultDate, onClose }: { api: MoneyApi; entry: Partial<Entry> | null; defaultDate: string; onClose: () => void }) {
  return (
    <Sheet open={!!entry} onClose={onClose} title={entry?.id ? "Edit entry" : "Add entry"}>
      {entry && <EntryForm key={entry.id ?? "new"} api={api} entry={entry} defaultDate={defaultDate} onClose={onClose} />}
    </Sheet>
  );
}
function EntryForm({ api, entry, defaultDate, onClose }: { api: MoneyApi; entry: Partial<Entry>; defaultDate: string; onClose: () => void }) {
  const [name, setName] = useState(entry.name ?? "");
  const [date, setDate] = useState(entry.on_date ?? defaultDate);
  const est = !!entry.estimated && entry.amount_high != null;
  const [amount, setAmount] = useState(entry.amount && !est ? String(Math.abs(entry.amount)) : "");
  const [inflow, setInflow] = useState(num(entry.amount) > 0);
  const [kind, setKind] = useState<EntryKind>(entry.kind ?? "bill");
  const [note, setNote] = useState(entry.note ?? "");
  const [accountId, setAccountId] = useState(entry.account_id ?? "");
  const [error, setError] = useState<string | null>(null);
  const debts = api.accounts.filter((a) => a.kind !== "checking");
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    void commit(false);
  };
  const commit = async (paid: boolean) => {
    const base = { name: name.trim(), on_date: date, kind, note: orNull(note), account_id: accountId || null };
    // An estimate keeps its range until you type what it came to.
    const row: Record<string, unknown> = { ...base };
    if (!(est && amount.trim() === "")) Object.assign(row, { amount: (inflow ? 1 : -1) * parseAmt(amount), estimated: false });
    if (paid) Object.assign(row, { done: true, cleared_on: todayCT() });
    const err = await api.run((sb) => (entry.id ? sb.from("money_entries").update(row).eq("id", entry.id) : sb.from("money_entries").insert(row)));
    if (err) setError(err);
    else onClose();
  };
  const del = async () => {
    const err = await api.run((sb) => sb.from("money_entries").delete().eq("id", entry.id!));
    if (err) setError(err);
    else onClose();
  };
  return (
    <form className="space-y-3" onSubmit={save}>
      <Field label="Name">
        <input className="input" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Rent, paycheck, vet…" />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Date">
          <input type="date" className="input" required value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label={est ? "What it came to" : "Amount"}>
          <input
            className="input"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder={est ? rangeLabel(entry.amount_low, entry.amount_high) : "0.00"}
          />
        </Field>
      </div>
      {est && (
        <p className="text-sm text-amber-800 dark:text-amber-300">
          An estimate: usually {rangeLabel(entry.amount_low, entry.amount_high)}. Type the real amount from the statement, or leave it blank to keep
          the estimate.
        </p>
      )}
      <Dir inflow={inflow} onChange={setInflow} />
      <div className="grid grid-cols-2 gap-2">
        <Field label="Type">
          <select
            className="input"
            value={kind}
            onChange={(e) => {
              const k = e.target.value as EntryKind;
              setKind(k);
              setInflow(k === "income");
            }}
          >
            {KIND_OPTS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Pays down (optional)">
          <select className="input" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">—</option>
            {debts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Note (optional)">
        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Estimate, includes new charges…" />
      </Field>
      {est && !entry.done && (
        <button type="button" className="btn-outline w-full" disabled={amount.trim() === "" || !name.trim()} onClick={() => void commit(true)}>
          Save and mark paid
        </button>
      )}
      <Actions onDelete={entry.id ? del : undefined} onCancel={onClose} saveLabel={entry.id ? "Save" : "Add"} error={error} />
    </form>
  );
}

// ---- recurring (monthly bills, subscriptions, paychecks) ---------------------------------------

export function RecurringSheet({ api, item, asOf, onClose }: { api: MoneyApi; item: Partial<Recurring> | null; asOf: string; onClose: () => void }) {
  return (
    <Sheet open={!!item} onClose={onClose} title={item?.id ? "Edit bill" : "Add bill or paycheck"}>
      {item && <RecurringForm key={item.id ?? "new"} api={api} item={item} asOf={asOf} onClose={onClose} />}
    </Sheet>
  );
}
function RecurringForm({ api, item, asOf, onClose }: { api: MoneyApi; item: Partial<Recurring>; asOf: string; onClose: () => void }) {
  const [name, setName] = useState(item.name ?? "");
  const [amount, setAmount] = useState(item.amount ? String(Math.abs(item.amount)) : "");
  const [inflow, setInflow] = useState(num(item.amount) > 0);
  const [kind, setKind] = useState<EntryKind>(item.kind ?? "bill");
  const [freq, setFreq] = useState(item.freq ?? "monthly");
  // A bill that changes each month: no set amount, a low and a high instead.
  const [varies, setVaries] = useState(!!item.id && num(item.amount) === 0);
  const [low, setLow] = useState(item.amount_low != null ? String(item.amount_low) : "");
  const [high, setHigh] = useState(item.amount_high != null ? String(item.amount_high) : "");
  const [day, setDay] = useState(String(item.day ?? 1));
  const [anchor, setAnchor] = useState(item.anchor ?? asOf);
  const [end, setEnd] = useState(item.end_on ?? "");
  const [category, setCategory] = useState(item.category ?? "");
  const [autopay, setAutopay] = useState(item.autopay ?? false);
  const [inForecast, setInForecast] = useState(item.in_forecast ?? true);
  const [share, setShare] = useState(item.share != null ? String(item.share) : "");
  const [splitWith, setSplitWith] = useState(item.split_with ?? "");
  const [accountId, setAccountId] = useState(item.account_id ?? "");
  const linked = api.accounts.find((a) => a.id === accountId);
  // A balance lives on a payment plan or loan; a bill with none gets one made for it on save.
  const owes = linked && (linked.kind === "plan" || linked.kind === "loan") ? linked : null;
  const [balance, setBalance] = useState(owes ? String(owes.balance) : "");
  const [error, setError] = useState<string | null>(null);
  const today = todayCT();
  const balNum = balance.trim() === "" ? null : parseAmt(balance);
  // Other bills paying the same plan: the balance is for all of them, so the estimate uses every payment.
  const sharers = owes ? api.recurring.filter((x) => x.id !== item.id && x.active && x.account_id === owes.id && x.kind !== "income" && x.kind !== "savings") : [];
  const myDay = Math.min(31, Math.max(1, parseInt(day) || 1));
  const plan =
    !inflow && balNum
      ? sharers.length
        ? payoff(
            {
              freq: "monthly",
              day: Math.min(myDay, ...sharers.map((x) => x.day ?? 1)),
              anchor: null,
              amount: -(Math.abs(parseAmt(amount)) + sharers.reduce((t, x) => t + monthlyCost(x), 0)),
              end_on: end || null,
            },
            balNum,
            today,
          )
        : payoff({ freq, day: freq === "monthly" ? myDay : null, anchor: freq !== "monthly" ? anchor : item.anchor ?? null, amount: parseAmt(amount), end_on: end || null }, balNum, today)
      : null;
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const lo = varies && low.trim() ? parseAmt(low) : null;
    const hi = varies && high.trim() ? parseAmt(high) : null;
    if (varies && lo != null && hi == null) return setError("Add the high end too, or leave both blank.");
    if (lo != null && hi != null && lo > hi) return setError("The low end is more than the high end.");
    let acct = accountId || null;
    if (!inflow && balNum != null) {
      if (owes) {
        if (balNum !== Math.abs(num(owes.balance))) {
          const err = await api.run((sb) => sb.from("accounts").update({ balance: balNum, as_of: today }).eq("id", owes.id));
          if (err) return setError(err);
        }
      } else if (!linked || !isLiability(linked.kind)) {
        const { data, error: err } = await api.supabase.from("accounts").insert({ name: name.trim() || "Payment plan", kind: "plan", balance: balNum, as_of: today }).select("id").single();
        if (err) return setError(err.message);
        acct = data.id;
      }
    }
    const row = {
      name: name.trim(),
      amount: varies ? 0 : (inflow ? 1 : -1) * parseAmt(amount) || 0,
      amount_low: hi != null ? (lo ?? 0) : null,
      amount_high: hi,
      kind,
      freq,
      day: freq === "monthly" ? Math.min(31, Math.max(1, parseInt(day) || 1)) : null,
      anchor: freq !== "monthly" ? anchor : null,
      end_on: end || null,
      category: orNull(category),
      autopay,
      in_forecast: inForecast,
      share: orNum(share),
      split_with: orNull(splitWith),
      account_id: acct,
    };
    const err = await api.run((sb) => (item.id ? sb.from("money_recurring").update(row).eq("id", item.id) : sb.from("money_recurring").insert(row)));
    if (err) return setError(err);
    if (item.id) {
      // Payments already in the forecast that aren't paid yet follow the bill: its name, amount or range, day.
      const prev = item as Recurring;
      const now = { ...prev, ...row, active: prev.active ?? true } as Recurring;
      const e2 = await applyDrift(api, billDrift([now], api.entries.filter((x) => x.recurring_id === prev.id), today, prev));
      if (e2) return setError(e2);
    }
    onClose();
  };
  const del = async () => {
    const err = await stopBill(api, item as Recurring, today);
    if (err) setError(err);
    else onClose();
  };
  return (
    <form className="space-y-3" onSubmit={save}>
      <p className="text-sm text-stone-500">
        For a card payment or a bill that changes each month, tick Changes each month and give a low and a high. The forecast plans with it
        until you enter the real amount.
      </p>
      <Field label="Name">
        <input className="input" required value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Amount">
          <input
            className="input disabled:bg-stone-100 dark:disabled:bg-stone-800"
            inputMode="decimal"
            value={varies ? "" : amount}
            disabled={varies}
            onChange={(e) => setAmount(e.target.value)}
            placeholder={varies ? "Varies" : "0"}
          />
        </Field>
        <Field label="Type">
          <select
            className="input"
            value={kind}
            onChange={(e) => {
              const k = e.target.value as EntryKind;
              setKind(k);
              setInflow(k === "income");
            }}
          >
            {KIND_OPTS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Dir inflow={inflow} onChange={setInflow} />
      {!inflow && (
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={varies} onChange={(e) => setVaries(e.target.checked)} />
            Changes each month
          </label>
          {varies && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Usually at least">
                  <input className="input" inputMode="decimal" value={low} onChange={(e) => setLow(e.target.value)} placeholder="Low" />
                </Field>
                <Field label="At most">
                  <input className="input" inputMode="decimal" value={high} onChange={(e) => setHigh(e.target.value)} placeholder="High" />
                </Field>
              </div>
              <p className="text-xs text-stone-500">
                {high.trim()
                  ? "Each month it lands in the forecast as an estimate. Pick which end to plan for on the Forecast tab, and enter the real amount when the statement comes."
                  : "Leave these blank and it lands at $0, flagged so you fill it in."}
              </p>
            </>
          )}
        </div>
      )}
      {!inflow && (
        <div className="space-y-1">
          <Field label={linked && !owes && isLiability(linked.kind) ? `Balance left (on ${linked.name})` : "Balance left (optional)"}>
            <input
              className="input"
              inputMode="decimal"
              value={linked && !owes && isLiability(linked.kind) ? String(linked.balance) : balance}
              disabled={!!linked && !owes && isLiability(linked.kind)}
              onChange={(e) => setBalance(e.target.value)}
              placeholder="What you still owe on it"
            />
          </Field>
          {plan ? (
            <p className="text-sm text-stone-600 dark:text-stone-400" role="status">
              {sharers.length ? "Paying them all, about" : "About"} {plan.payments} payment{plan.payments === 1 ? "" : "s"} left; {plan.payments === 1 ? "due" : "the last one"} {prettyDateYear(plan.last, today)}
              {!sharers.length && plan.lastAmount !== Math.abs(parseAmt(amount)) ? ` (${money(plan.lastAmount)})` : ""}.{" "}
              {end !== plan.last && !sharers.length && (
                <button type="button" className="font-medium text-stone-900 underline dark:text-stone-100" onClick={() => setEnd(plan.last)}>
                  Set Ends to {prettyDateYear(plan.last, today)}
                </button>
              )}
            </p>
          ) : (
            !owes && balNum == null && <p className="text-xs text-stone-500">For a payment plan or loan: it goes down each time you mark a payment paid.</p>
          )}
          {owes && (
            <p className="text-xs text-stone-500">
              {sharers.length
                ? `This is the total left on ${owes.name}, which ${sharers.map((x) => x.name).join(" and ")} also ${sharers.length === 1 ? "pays" : "pay"}. The estimate counts all of them. `
                : `Kept on ${owes.name} under Accounts. `}
              It goes down when you mark a payment paid.
            </p>
          )}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Field label="How often">
          <select className="input" value={freq} onChange={(e) => setFreq(e.target.value as Recurring["freq"])}>
            <option value="monthly">Monthly</option>
            <option value="biweekly">Every 2 weeks</option>
            <option value="yearly">Yearly</option>
          </select>
        </Field>
        {freq === "yearly" ? (
          <Field label="Next due">
            <input type="date" className="input" value={anchor} onChange={(e) => setAnchor(e.target.value)} />
          </Field>
        ) : freq === "monthly" ? (
          <Field label="Day of month">
            <input className="input" inputMode="numeric" value={day} onChange={(e) => setDay(e.target.value)} />
          </Field>
        ) : (
          <Field label="A recent date">
            <input type="date" className="input" value={anchor} onChange={(e) => setAnchor(e.target.value)} />
          </Field>
        )}
        <Field label="Ends (optional)">
          <input type="date" className="input" value={end} onChange={(e) => setEnd(e.target.value)} />
        </Field>
        <Field label="Category">
          <input className="input" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Rent, Subscriptions…" />
        </Field>
        <Field label="Your share (if split)">
          <input className="input" inputMode="decimal" value={share} onChange={(e) => setShare(e.target.value)} placeholder="—" />
        </Field>
        <Field label="Split with">
          <input className="input" value={splitWith} onChange={(e) => setSplitWith(e.target.value)} placeholder="—" />
        </Field>
      </div>
      <Field label="Pays down (optional)">
        <select className="input" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
          <option value="">—</option>
          {api.accounts
            .filter((a) => a.kind !== "checking")
            .map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
        </select>
      </Field>
      <label className="flex items-center gap-3">
        <input type="checkbox" className="h-5 w-5" checked={autopay} onChange={(e) => setAutopay(e.target.checked)} />
        <span>Autopay (no reminder task, just a heads-up the day before)</span>
      </label>
      <label className="flex items-center gap-3">
        <input type="checkbox" className="h-5 w-5" checked={inForecast} onChange={(e) => setInForecast(e.target.checked)} />
        <span>Comes out of checking (uncheck if it&apos;s charged to a card)</span>
      </label>
      {item.id && (
        <p className="text-xs text-stone-500">
          Done with it? {inflow ? "Stop this paycheck" : "Stop this bill"} takes it off this list and its unpaid payments out of the forecast. Ones you&apos;ve
          paid stay in your history.
        </p>
      )}
      <Actions
        onDelete={item.id ? del : undefined}
        deleteLabel={inflow ? "Stop this paycheck" : "Stop this bill"}
        onCancel={onClose}
        saveLabel={item.id ? "Save" : "Add"}
        error={error}
      />
    </form>
  );
}

// ---- accounts (cards, loans, plans, savings, other balances) -----------------------------------

export function AccountSheet({ api, account, onClose }: { api: MoneyApi; account: Partial<Account> | null; onClose: () => void }) {
  return (
    <Sheet open={!!account} onClose={onClose} title={account?.id ? "Edit account" : "Add account"}>
      {account && <AccountForm key={account.id ?? "new"} api={api} account={account} onClose={onClose} />}
    </Sheet>
  );
}
function AccountForm({ api, account, onClose }: { api: MoneyApi; account: Partial<Account>; onClose: () => void }) {
  const [name, setName] = useState(account.name ?? "");
  const [kind, setKind] = useState<AccountKind>(account.kind ?? "card");
  const [balance, setBalance] = useState(account.balance != null ? String(account.balance) : "");
  const [due, setDue] = useState(account.due_day != null ? String(account.due_day) : "");
  const [apr, setApr] = useState(account.apr != null ? String(account.apr) : "");
  const [promo, setPromo] = useState(account.promo_apr_ends ?? "");
  const [limit, setLimit] = useState(account.credit_limit != null ? String(account.credit_limit) : "");
  const [note, setNote] = useState(account.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const isChecking = account.id != null && account.id === api.checking?.id;
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const row = {
      name: name.trim(),
      kind,
      balance: Number(balance.replace(/[$,\s]/g, "")) || 0,
      as_of: todayCT(), // Chicago day, not UTC (after 6pm UTC is already tomorrow)
      due_day: due ? Math.min(31, Math.max(1, parseInt(due) || 1)) : null,
      apr: orNum(apr),
      promo_apr_ends: promo || null,
      credit_limit: orNum(limit),
      note: orNull(note),
      updated_at: new Date().toISOString(),
    };
    const err = await api.run((sb) => (account.id ? sb.from("accounts").update(row).eq("id", account.id) : sb.from("accounts").insert(row)));
    if (err) setError(err);
    else onClose();
  };
  const del = async () => {
    const err = await api.run((sb) => sb.from("accounts").update({ archived: true }).eq("id", account.id!));
    if (err) setError(err);
    else onClose();
  };
  return (
    <form className="space-y-3" onSubmit={save}>
      <Field label="Name">
        <input className="input" required value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Kind">
          <select className="input" value={kind} onChange={(e) => setKind(e.target.value as AccountKind)} disabled={isChecking}>
            {(Object.entries(ACCOUNT_KIND_LABEL) as [AccountKind, string][]).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Field>
        <Field label={kind === "card" || kind === "plan" || kind === "loan" ? "Balance owed" : "Balance"}>
          <input className="input" inputMode="decimal" value={balance} onChange={(e) => setBalance(e.target.value)} />
        </Field>
        <Field label="Due day of month">
          <input className="input" inputMode="numeric" value={due} onChange={(e) => setDue(e.target.value)} placeholder="—" />
        </Field>
        <Field label="APR %">
          <input className="input" inputMode="decimal" value={apr} onChange={(e) => setApr(e.target.value)} placeholder="—" />
        </Field>
        <Field label="0% APR ends">
          <input type="date" className="input" value={promo} onChange={(e) => setPromo(e.target.value)} />
        </Field>
        <Field label="Credit limit">
          <input className="input" inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} placeholder="—" />
        </Field>
      </div>
      <Field label="Note (optional)">
        <textarea className="input min-h-20" value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <Actions onDelete={account.id && !isChecking ? del : undefined} onCancel={onClose} saveLabel={account.id ? "Save" : "Add"} error={error} />
    </form>
  );
}

// ---- update balance (checking + cushion; cleared items drop off) -------------------------------

export function UpdateBalanceSheet({ api, open, today, onClose }: { api: MoneyApi; open: boolean; today: string; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Update balance">
      {open && <UpdateBalanceForm api={api} today={today} onClose={onClose} />}
    </Sheet>
  );
}
function UpdateBalanceForm({ api, today, onClose }: { api: MoneyApi; today: string; onClose: () => void }) {
  const [bal, setBal] = useState(String(api.checking?.balance ?? ""));
  const [asOf, setAsOf] = useState(today);
  const [cushion, setCushion] = useState(String(api.settings?.cushion ?? 1500));
  const [error, setError] = useState<string | null>(null);
  const cleared = api.entries.filter((e) => e.done).length;
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const balance = Number(bal.replace(/[$,\s]/g, "")) || 0;
    const err = await api.run(async (sb) => {
      const r1 = api.checking
        ? await sb.from("accounts").update({ balance, as_of: asOf, updated_at: new Date().toISOString() }).eq("id", api.checking.id)
        : await sb.from("accounts").insert({ name: "Checking", kind: "checking", balance, as_of: asOf });
      if (r1.error) return r1;
      const r2 = await sb.from("money_settings").update({ cushion: Number(cushion.replace(/[$,\s]/g, "")) || 0, updated_at: new Date().toISOString() }).eq("user_id", api.settings!.user_id);
      if (r2.error) return r2;
      return sb.from("money_entries").update({ settled: true }).eq("done", true).eq("settled", false);
    });
    if (err) setError(err);
    else onClose();
  };
  return (
    <form className="space-y-3" onSubmit={save}>
      <p className="text-sm text-stone-500">
        Enter what&apos;s in checking right now.{" "}
        {cleared
          ? `The ${cleared} item${cleared > 1 ? "s" : ""} you've checked off ${cleared > 1 ? "are" : "is"} already in this balance, so ${cleared > 1 ? "they'll" : "it'll"} come off the list.`
          : "Check off items as they clear so they come off the list next time."}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Checking balance">
          <input className="input" inputMode="decimal" required value={bal} onChange={(e) => setBal(e.target.value)} />
        </Field>
        <Field label="As of">
          <input type="date" className="input" required value={asOf} onChange={(e) => setAsOf(e.target.value)} />
        </Field>
      </div>
      <Field label="Cushion to keep in checking">
        <input className="input" inputMode="decimal" value={cushion} onChange={(e) => setCushion(e.target.value)} />
      </Field>
      <Actions onCancel={onClose} saveLabel="Update" error={error} />
    </form>
  );
}

// ---- budget line -------------------------------------------------------------------------------

export function BudgetSheet({ api, budget, onClose }: { api: MoneyApi; budget: Partial<Budget> | null; onClose: () => void }) {
  return (
    <Sheet open={!!budget} onClose={onClose} title={budget?.id ? "Edit budget" : "Add budget"}>
      {budget && <BudgetForm key={budget.id ?? budget.category ?? "new"} api={api} budget={budget} onClose={onClose} />}
    </Sheet>
  );
}
function BudgetForm({ api, budget, onClose }: { api: MoneyApi; budget: Partial<Budget>; onClose: () => void }) {
  const [category, setCategory] = useState(budget.category ?? "");
  const [monthly, setMonthly] = useState(budget.monthly != null ? String(budget.monthly) : "");
  const [error, setError] = useState<string | null>(null);
  const cats = [...new Set(api.txns.map((t) => t.category))].sort();
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const row = { category: category.trim(), monthly: parseAmt(monthly) };
    const err = await api.run((sb) => (budget.id ? sb.from("budgets").update(row).eq("id", budget.id) : sb.from("budgets").upsert(row, { onConflict: "user_id,category" })));
    if (err) setError(err);
    else onClose();
  };
  const del = async () => {
    const err = await api.run((sb) => sb.from("budgets").delete().eq("id", budget.id!));
    if (err) setError(err);
    else onClose();
  };
  return (
    <form className="space-y-3" onSubmit={save}>
      <Field label="Category">
        <input className="input" required list="money-cats" value={category} onChange={(e) => setCategory(e.target.value)} />
        <datalist id="money-cats">
          {cats.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </Field>
      <Field label="Monthly budget">
        <input className="input" inputMode="decimal" required value={monthly} onChange={(e) => setMonthly(e.target.value)} />
      </Field>
      <Actions onDelete={budget.id ? del : undefined} onCancel={onClose} saveLabel={budget.id ? "Save" : "Add"} error={error} />
    </form>
  );
}

// ---- savings / payoff goal ---------------------------------------------------------------------

export function GoalSheet({ api, goal, onClose }: { api: MoneyApi; goal: Partial<MoneyGoal> | null; onClose: () => void }) {
  return (
    <Sheet open={!!goal} onClose={onClose} title={goal?.id ? "Edit goal" : "Add savings goal"}>
      {goal && <GoalForm key={goal.id ?? "new"} api={api} goal={goal} onClose={onClose} />}
    </Sheet>
  );
}
function GoalForm({ api, goal, onClose }: { api: MoneyApi; goal: Partial<MoneyGoal>; onClose: () => void }) {
  const [name, setName] = useState(goal.name ?? "");
  const [kind, setKind] = useState(goal.kind ?? "save");
  const [target, setTarget] = useState(goal.target != null ? String(goal.target) : "");
  const [saved, setSaved] = useState(goal.saved != null ? String(goal.saved) : "");
  const [date, setDate] = useState(goal.target_date ?? "");
  const [per, setPer] = useState(goal.per_paycheck != null ? String(goal.per_paycheck) : "");
  const [note, setNote] = useState(goal.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const row = { name: name.trim(), kind, target: orNum(target), saved: Number(saved.replace(/[$,\s]/g, "")) || 0, target_date: date || null, per_paycheck: orNum(per), note: orNull(note) };
    const err = await api.run((sb) => (goal.id ? sb.from("money_goals").update(row).eq("id", goal.id) : sb.from("money_goals").insert(row)));
    if (err) setError(err);
    else onClose();
  };
  const del = async () => {
    const err = await api.run((sb) => sb.from("money_goals").delete().eq("id", goal.id!));
    if (err) setError(err);
    else onClose();
  };
  return (
    <form className="space-y-3" onSubmit={save}>
      <Field label="Name">
        <input className="input" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Emergency fund" />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Kind">
          <select className="input" value={kind} onChange={(e) => setKind(e.target.value as MoneyGoal["kind"])}>
            <option value="save">Save up</option>
            <option value="payoff">Pay off</option>
          </select>
        </Field>
        <Field label="Target">
          <input className="input" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="—" />
        </Field>
        <Field label={kind === "payoff" ? "Paid so far" : "Saved so far"}>
          <input className="input" inputMode="decimal" value={saved} onChange={(e) => setSaved(e.target.value)} placeholder="0" />
        </Field>
        <Field label="By (optional)">
          <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Per paycheck">
          <input className="input" inputMode="decimal" value={per} onChange={(e) => setPer(e.target.value)} placeholder="—" />
        </Field>
      </div>
      <Field label="Note (optional)">
        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <Actions onDelete={goal.id ? del : undefined} onCancel={onClose} saveLabel={goal.id ? "Save" : "Add"} error={error} />
    </form>
  );
}

// ---- one transaction (manual entry) ------------------------------------------------------------

export function TxnSheet({ api, txn, today, onClose }: { api: MoneyApi; txn: Partial<Txn> | null; today: string; onClose: () => void }) {
  return (
    <Sheet open={!!txn} onClose={onClose} title={txn?.id ? "Edit transaction" : "Add transaction"}>
      {txn && <TxnForm key={txn.id ?? "new"} api={api} txn={txn} today={today} onClose={onClose} />}
    </Sheet>
  );
}
function TxnForm({ api, txn, today, onClose }: { api: MoneyApi; txn: Partial<Txn>; today: string; onClose: () => void }) {
  const [desc, setDesc] = useState(txn.description ?? "");
  const [date, setDate] = useState(txn.posted_on ?? today);
  const [amount, setAmount] = useState(txn.amount ? String(Math.abs(txn.amount)) : "");
  const [inflow, setInflow] = useState(num(txn.amount) > 0);
  const [category, setCategory] = useState(txn.category ?? "");
  const [account, setAccount] = useState(txn.account ?? "");
  const [error, setError] = useState<string | null>(null);
  const cats = [...new Set([...api.budgets.map((b) => b.category), ...api.txns.map((t) => t.category)])].sort();
  const accts = [...new Set(api.txns.map((t) => t.account).filter(Boolean) as string[])].sort();
  // Changed the category? Offer a rule for this merchant, so the rest of its transactions (and future imports) follow.
  const key = merchantKey(desc);
  const newCat = category.trim();
  const canRule = !!txn.id && key.length >= 2 && !!newCat && newCat !== txn.category && !NOT_SPENDING.has(newCat) && !NOT_SPENDING.has(txn.category ?? "");
  const others = canRule ? sameMerchant(api.txns, key, newCat).filter((t) => t.id !== txn.id) : [];
  const [always, setAlways] = useState(true);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const row = { description: desc.trim(), posted_on: date, amount: (inflow ? 1 : -1) * parseAmt(amount), category: category.trim() || "Other", account: orNull(account) };
    const err = await api.run(async (sb) => {
      const r = await (txn.id ? sb.from("transactions").update(row).eq("id", txn.id) : sb.from("transactions").insert({ ...row, source: "manual" }));
      if (r.error || !canRule || !always) return r;
      const rule = await sb.from("money_merchants").upsert({ key, category: newCat }, { onConflict: "user_id,key" });
      if (rule.error) return rule;
      const ids = others.map((t) => t.id!);
      for (let i = 0; i < ids.length; i += 200) {
        const u = await sb.from("transactions").update({ category: newCat }).in("id", ids.slice(i, i + 200));
        if (u.error) return u;
      }
      return { error: null };
    });
    if (err) setError(err);
    else onClose();
  };
  const del = async () => {
    const err = await api.run((sb) => sb.from("transactions").delete().eq("id", txn.id!));
    if (err) setError(err);
    else onClose();
  };
  return (
    <form className="space-y-3" onSubmit={save}>
      <Field label="Description">
        <input className="input" required value={desc} onChange={(e) => setDesc(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Date">
          <input type="date" className="input" required value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Amount">
          <input className="input" inputMode="decimal" required value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
      </div>
      <Dir inflow={inflow} onChange={setInflow} />
      <div className="grid grid-cols-2 gap-2">
        <Field label="Category">
          <input className="input" list="money-txn-cats" value={category} onChange={(e) => setCategory(e.target.value)} />
          <datalist id="money-txn-cats">
            {cats.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>
        <Field label="Account">
          <input className="input" list="money-txn-accts" value={account} onChange={(e) => setAccount(e.target.value)} />
          <datalist id="money-txn-accts">
            {accts.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>
      </div>
      {canRule && (
        <label className="flex min-h-11 items-start gap-2 rounded-lg bg-stone-50 p-2 text-sm dark:bg-stone-800">
          <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" checked={always} onChange={(e) => setAlways(e.target.checked)} />
          <span>
            Always put <strong>{billName(desc)}</strong> in {newCat}
            <span className="block text-xs text-stone-500">
              {others.length ? `Also changes ${others.length} other transaction${others.length === 1 ? "" : "s"} from the past year, and ` : "Applies to "}
              future imports.
            </span>
          </span>
        </label>
      )}
      <Actions onDelete={txn.id ? del : undefined} onCancel={onClose} saveLabel={txn.id ? "Save" : "Add"} error={error} />
    </form>
  );
}
