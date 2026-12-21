"use client";
import { useState } from "react";
import { addMonths, fillMonth, monthOf, type Entry, type Recurring } from "@/lib/money";
import { ImportForm } from "./ImportSheet";
import { Field } from "./MoneySheets";
import type { MoneyApi } from "./useMoney";

// One bulk insert: every row needs the same keys, or PostgREST sends null for the missing ones.
const REC_DEFAULTS: Partial<Recurring> = { anchor: null, day: null, autopay: false, category: null, account_id: null };

type BillRow = { name: string; amount: string; day: string; autopay: boolean };
type CardRow = { name: string; owed: string; due: string };
const amt = (v: string) => Math.abs(parseFloat(v.replace(/[$,\s]/g, ""))) || 0;
const dayOf = (v: string) => Math.min(31, Math.max(1, parseInt(v) || 1));

/**
 * First-time setup, for anyone (the owner starts from their imported data; your person starts here). Everything is
 * private to the person setting it up. Builds checking, the paycheck, monthly bills and cards, then
 * fills this month and next into the forecast. Rocket Money import is the optional last step.
 */
export function MoneySetup({ api, today, onImportStep }: { api: MoneyApi; today: string; onImportStep: (on: boolean) => void }) {
  const [step, setStep] = useState<"basics" | "import">("basics");
  const [balance, setBalance] = useState("");
  const [cushion, setCushion] = useState("500");
  const [pay, setPay] = useState("");
  const [payFreq, setPayFreq] = useState<"biweekly" | "monthly">("biweekly");
  const [payDate, setPayDate] = useState(today);
  const [payDay, setPayDay] = useState("1");
  const [save, setSave] = useState("");
  const [bills, setBills] = useState<BillRow[]>([
    { name: "Rent", amount: "", day: "1", autopay: false },
    { name: "", amount: "", day: "", autopay: false },
    { name: "", amount: "", day: "", autopay: false },
  ]);
  const [cards, setCards] = useState<CardRow[]>([{ name: "", owed: "", due: "" }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setBill = (i: number, p: Partial<BillRow>) => setBills((b) => b.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const setCard = (i: number, p: Partial<CardRow>) => setCards((c) => c.map((x, j) => (j === i ? { ...x, ...p } : x)));

  const finish = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const sb = api.supabase;
    try {
      const { data: checking, error: e1 } = await sb
        .from("accounts")
        .insert({ name: "Checking", kind: "checking", balance: Number(balance.replace(/[$,\s]/g, "")) || 0, as_of: today, sort: 0 })
        .select("id")
        .single();
      if (e1) throw e1;
      const cardRows = cards.filter((c) => c.name.trim());
      const { data: cardAccts, error: e2 } = cardRows.length
        ? await sb
            .from("accounts")
            .insert(
              cardRows.map((c, i) => ({
                name: c.name.trim(),
                kind: "card",
                balance: amt(c.owed),
                as_of: today,
                due_day: c.due ? dayOf(c.due) : null,
                sort: i + 1,
              })),
            )
            .select("id, name, due_day")
        : { data: [], error: null };
      if (e2) throw e2;

      const rec: Partial<Recurring>[] = [];
      if (amt(pay))
        rec.push({
          name: "Paycheck",
          amount: amt(pay),
          kind: "income",
          freq: payFreq,
          anchor: payFreq === "biweekly" ? payDate : null,
          day: payFreq === "monthly" ? dayOf(payDay) : null,
          category: "Income",
        });
      if (amt(save))
        rec.push({
          name: "Savings",
          amount: -amt(save),
          kind: "savings",
          freq: payFreq,
          anchor: payFreq === "biweekly" ? payDate : null,
          day: payFreq === "monthly" ? dayOf(payDay) : null,
          category: "Transfer",
        });
      for (const b of bills.filter((b) => b.name.trim() && amt(b.amount)))
        rec.push({
          name: b.name.trim(),
          amount: -amt(b.amount),
          kind: "bill",
          freq: "monthly",
          day: dayOf(b.day),
          autopay: b.autopay,
          category: b.name.trim(),
        });
      for (const c of (cardAccts ?? []) as { id: string; name: string; due_day: number | null }[])
        if (c.due_day) rec.push({ name: `${c.name} payment`, amount: 0, kind: "card", freq: "monthly", day: c.due_day, account_id: c.id });
      const { data: recurring, error: e3 } = rec.length
        ? await sb
            .from("money_recurring")
            .insert(rec.map((x) => ({ ...REC_DEFAULTS, ...x })))
            .select("*")
        : { data: [], error: null };
      if (e3) throw e3;

      // This month (from today) and next month go straight into the forecast.
      const r = (recurring ?? []) as Recurring[];
      const first = fillMonth(r, [], monthOf(today), today);
      const second = fillMonth(r, first as Entry[], addMonths(monthOf(today), 1), today);
      if (first.length + second.length) {
        const { error: e4 } = await sb.from("money_entries").insert([...first, ...second]);
        if (e4) throw e4;
      }
      const { error: e5 } = await sb
        .from("money_settings")
        .upsert(
          { cushion: amt(cushion), checking_account_id: checking.id, set_up_at: new Date().toISOString() },
          { onConflict: "user_id" },
        );
      if (e5) throw e5;
      setStep("import");
      onImportStep(true);
    } catch (err) {
      setError((err as { message?: string }).message ?? "Couldn't save that. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (step === "import")
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <h1 className="text-2xl font-bold">You&apos;re set up</h1>
        <section className="card space-y-3 p-4">
          <h2 className="font-semibold">Bring in transactions (optional)</h2>
          <p className="text-sm text-stone-500">
            If you use Rocket Money, export your transactions as a CSV and add it here. It fills spending vs budget and income vs spending.
            You can do this any time from Spending.
          </p>
          <ImportForm api={api} compact />
        </section>
        <button
          className="btn-primary w-full"
          onClick={() => {
            onImportStep(false);
            void api.reload();
          }}
        >
          Go to Money
        </button>
      </div>
    );

  return (
    <form className="mx-auto max-w-2xl space-y-4" onSubmit={finish}>
      <div>
        <h1 className="text-2xl font-bold">Set up Money</h1>
        <p className="text-stone-500">
          A few numbers and your forecast is ready. Only you can see this, and you can change all of it later.
        </p>
      </div>

      <section className="card space-y-3 p-4">
        <h2 className="font-semibold">1. Checking</h2>
        <div className="grid grid-cols-2 gap-2">
          <Field label="What's in checking now">
            <input
              className="input"
              inputMode="decimal"
              required
              value={balance}
              onChange={(e) => setBalance(e.target.value)}
              placeholder="0.00"
            />
          </Field>
          <Field label="Cushion to keep">
            <input className="input" inputMode="decimal" value={cushion} onChange={(e) => setCushion(e.target.value)} />
          </Field>
        </div>
      </section>

      <section className="card space-y-3 p-4">
        <h2 className="font-semibold">2. Paycheck</h2>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Take-home pay">
            <input className="input" inputMode="decimal" value={pay} onChange={(e) => setPay(e.target.value)} placeholder="0.00" />
          </Field>
          <Field label="How often">
            <select className="input" value={payFreq} onChange={(e) => setPayFreq(e.target.value as "biweekly" | "monthly")}>
              <option value="biweekly">Every 2 weeks</option>
              <option value="monthly">Monthly</option>
            </select>
          </Field>
          {payFreq === "biweekly" ? (
            <Field label="A recent payday">
              <input type="date" className="input" value={payDate} onChange={(e) => setPayDate(e.target.value)} />
            </Field>
          ) : (
            <Field label="Day of month">
              <input className="input" inputMode="numeric" value={payDay} onChange={(e) => setPayDay(e.target.value)} />
            </Field>
          )}
          <Field label="To savings each paycheck">
            <input className="input" inputMode="decimal" value={save} onChange={(e) => setSave(e.target.value)} placeholder="optional" />
          </Field>
        </div>
      </section>

      <section className="card space-y-2 p-4">
        <h2 className="font-semibold">3. Monthly bills</h2>
        <p className="text-sm text-stone-500">
          The ones that come out of checking. Bills without autopay get a reminder task 3 days before they&apos;re due.
        </p>
        {bills.map((b, i) => (
          <div key={i} className="grid grid-cols-[1fr_5.5rem_4rem] items-end gap-2 sm:grid-cols-[1fr_7rem_5rem_auto]">
            <Field label={i === 0 ? "Bill" : ""}>
              <input
                className="input"
                value={b.name}
                onChange={(e) => setBill(i, { name: e.target.value })}
                placeholder="Name"
                aria-label={`Bill ${i + 1} name`}
              />
            </Field>
            <Field label={i === 0 ? "Amount" : ""}>
              <input
                className="input"
                inputMode="decimal"
                value={b.amount}
                onChange={(e) => setBill(i, { amount: e.target.value })}
                aria-label={`Bill ${i + 1} amount`}
              />
            </Field>
            <Field label={i === 0 ? "Day" : ""}>
              <input
                className="input"
                inputMode="numeric"
                value={b.day}
                onChange={(e) => setBill(i, { day: e.target.value })}
                aria-label={`Bill ${i + 1} day`}
              />
            </Field>
            <label className="col-span-3 flex min-h-11 items-center gap-2 text-sm sm:col-span-1">
              <input type="checkbox" className="h-5 w-5" checked={b.autopay} onChange={(e) => setBill(i, { autopay: e.target.checked })} />{" "}
              Autopay
            </label>
          </div>
        ))}
        <button
          type="button"
          className="btn-ghost text-sm"
          onClick={() => setBills((b) => [...b, { name: "", amount: "", day: "", autopay: false }])}
        >
          + Another bill
        </button>
      </section>

      <section className="card space-y-2 p-4">
        <h2 className="font-semibold">4. Credit cards (optional)</h2>
        <p className="text-sm text-stone-500">
          What you owe and when it&apos;s due. The payment shows up in your forecast to fill in each month.
        </p>
        {cards.map((c, i) => (
          <div key={i} className="grid grid-cols-[1fr_6rem_4rem] items-end gap-2">
            <Field label={i === 0 ? "Card" : ""}>
              <input
                className="input"
                value={c.name}
                onChange={(e) => setCard(i, { name: e.target.value })}
                placeholder="Name"
                aria-label={`Card ${i + 1} name`}
              />
            </Field>
            <Field label={i === 0 ? "Owed" : ""}>
              <input
                className="input"
                inputMode="decimal"
                value={c.owed}
                onChange={(e) => setCard(i, { owed: e.target.value })}
                aria-label={`Card ${i + 1} owed`}
              />
            </Field>
            <Field label={i === 0 ? "Due day" : ""}>
              <input
                className="input"
                inputMode="numeric"
                value={c.due}
                onChange={(e) => setCard(i, { due: e.target.value })}
                aria-label={`Card ${i + 1} due day`}
              />
            </Field>
          </div>
        ))}
        <button type="button" className="btn-ghost text-sm" onClick={() => setCards((c) => [...c, { name: "", owed: "", due: "" }])}>
          + Another card
        </button>
      </section>

      {error && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
      <button className="btn-primary w-full" disabled={busy}>
        {busy ? "Setting up…" : "Make my forecast"}
      </button>
    </form>
  );
}
