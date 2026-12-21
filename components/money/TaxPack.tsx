"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useData } from "@/components/DataProvider";
import { money, num, shortDay, type Account, type Recurring, type Txn } from "@/lib/money";
import { supabaseBrowser } from "@/lib/supabase/client";
import { taxCsv, taxPack, taxYear, type TaxGroupId } from "@/lib/tax-pack";

type Saved = { groups: Partial<Record<TaxGroupId, string[]>>; checks: Record<string, string[]>; columns: boolean };

/** Every row, 1000 at a time (Supabase sends at most 1000 per request). */
async function allTxns(year: number) {
  const sb = supabaseBrowser();
  const out: Txn[] = [];
  for (let i = 0; i < 50; i++) {
    const { data, error } = await sb
      .from("transactions")
      .select("id, posted_on, description, category, amount, account")
      .gte("posted_on", `${year}-01-01`)
      .lte("posted_on", `${year}-12-31`)
      .order("posted_on")
      .order("id")
      .range(i * 1000, i * 1000 + 999);
    if (error || !data) break;
    out.push(...(data as Txn[]));
    if (data.length < 1000) break;
  }
  return out;
}

/** Money → Tax pack: everything for one tax year in one place, to print or hand over as a CSV. Never sent to Claude. */
export function TaxPackView() {
  const { userId, today } = useData();
  const [year, setYear] = useState(() => taxYear(today));
  const [base, setBase] = useState<{ accounts: Account[]; recurring: Recurring[]; saved: Saved; setUp: boolean } | null>(null);
  const [got, setGot] = useState<{ year: number; txns: Txn[] } | null>(null);
  const [editing, setEditing] = useState<TaxGroupId | null>(null);
  const [open, setOpen] = useState<Set<TaxGroupId>>(new Set());
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    const t = setTimeout(async () => {
      const sb = supabaseBrowser();
      const [s, a, r] = await Promise.all([sb.from("money_settings").select("*").maybeSingle(), sb.from("accounts").select("*"), sb.from("money_recurring").select("*").eq("active", true)]);
      const st = (s.data ?? {}) as { set_up_at?: string | null; tax_groups?: Saved["groups"]; tax_checks?: Saved["checks"] };
      setBase({
        accounts: (a.data ?? []) as Account[],
        recurring: ((r.data ?? []) as Recurring[]).map((x) => ({ ...x, amount: num(x.amount), share: x.share == null ? null : num(x.share) })),
        saved: { groups: st.tax_groups ?? {}, checks: st.tax_checks ?? {}, columns: "tax_groups" in st },
        setUp: !!st.set_up_at,
      });
    }, 0);
    return () => clearTimeout(t);
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    let live = true;
    void allTxns(year).then((txns) => live && setGot({ year, txns }));
    return () => {
      live = false;
    };
  }, [userId, year]);

  const p = useMemo(() => (base && got?.year === year ? taxPack({ txns: got.txns, accounts: base.accounts, recurring: base.recurring, saved: base.saved.groups }, year) : null), [base, got, year]);
  const allCats = useMemo(() => (p ? [...new Set(p.txns.filter((t) => t.amount < 0).map((t) => t.category))].sort() : []), [p]);

  const save = useCallback(
    async (patch: Partial<{ tax_groups: Saved["groups"]; tax_checks: Saved["checks"] }>) => {
      if (!base?.saved.columns) return setMsg("Run the tax pack SQL in Supabase to save this.");
      const { error } = await supabaseBrowser().from("money_settings").update(patch).eq("user_id", userId!);
      setMsg(error ? "Couldn't save. Try again." : null);
    },
    [base, userId],
  );

  if (!base) return <p className="p-4 text-stone-500">Loading…</p>;
  if (!base.setUp)
    return (
      <p className="card p-4">
        Set up <Link href="/money" className="font-medium text-emerald-700 dark:text-emerald-400">Money</Link> first, then come back for your tax pack.
      </p>
    );

  const checks = new Set(base.saved.checks[String(year)] ?? []);
  const tick = (key: string, on: boolean) => {
    const next = new Set(checks);
    if (on) next.add(key);
    else next.delete(key);
    const all = { ...base.saved.checks, [String(year)]: [...next] };
    setBase({ ...base, saved: { ...base.saved, checks: all } });
    void save({ tax_checks: all });
  };
  const pickCat = (g: TaxGroupId, cat: string, on: boolean) => {
    const cur = new Set(p!.groups.find((x) => x.id === g)!.categories);
    if (on) cur.add(cat);
    else cur.delete(cat);
    const groups = { ...base.saved.groups, [g]: [...cur].sort() };
    setBase({ ...base, saved: { ...base.saved, groups } });
    void save({ tax_groups: groups });
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([taxCsv(p!)], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `tax-pack-${year}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const thisYear = +today.slice(0, 4);

  return (
    <div className="print-area mx-auto max-w-3xl space-y-4">
      <header className="flex items-center gap-1">
        <div className="mr-auto min-w-0">
          <h1 className="truncate text-2xl font-bold tracking-tight md:text-3xl">{year} tax pack</h1>
          <p className="text-sm text-stone-500">From your Money imports. Not tax advice.</p>
        </div>
        <button className="btn-ghost w-11 px-0 text-xl print:hidden" onClick={() => setYear(year - 1)} aria-label="Previous year">
          ‹
        </button>
        <button className="btn-ghost w-11 px-0 text-xl print:hidden" onClick={() => setYear(year + 1)} disabled={year >= thisYear} aria-label="Next year">
          ›
        </button>
      </header>

      {!base.saved.columns && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 print:hidden dark:bg-amber-950 dark:text-amber-200">
          Run <code>supabase/migrations/20270205000000_tax_pack.sql</code> in Supabase so your category picks and ticks are saved.
        </p>
      )}
      {msg && (
        <p className="text-sm text-red-700 print:hidden dark:text-red-400" role="status">
          {msg}
        </p>
      )}

      {!p ? (
        <p className="text-stone-500">Adding up {year}…</p>
      ) : p.txns.length === 0 ? (
        <p className="card p-4 text-stone-500">No transactions in {year}. Import Rocket Money CSVs that cover the year from Money → Spending.</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2 print:hidden">
            <button className="btn-primary" onClick={download}>
              Download CSV
            </button>
            <button className="btn-outline" onClick={() => window.print()}>
              Print or save as PDF
            </button>
          </div>
          {p.partial && (
            <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200" role="status">
              Your transactions for {year} run from {shortDay(p.first!)} to {shortDay(p.last!)}, so part of the year may be missing. Import a Rocket Money CSV that covers all of {year} to fill it in.
            </p>
          )}

          <section className="card p-4" aria-label="Income">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-semibold">Income</h2>
              <span className="tnum font-semibold">{money(p.income.total)}</span>
            </div>
            {p.income.sources.length > 0 ? (
              <ul className="mt-2 divide-y divide-stone-200 text-sm dark:divide-stone-800">
                {p.income.sources.slice(0, 10).map((s) => (
                  <li key={s.name} className="flex justify-between gap-2 py-1.5">
                    <span className="min-w-0 truncate">
                      {s.name} <span className="text-stone-500">· {s.count} deposit{s.count === 1 ? "" : "s"}</span>
                    </span>
                    <span className="tnum shrink-0">{money(s.total)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-stone-500">Nothing categorized as Income.</p>
            )}
            <p className="mt-2 text-xs text-stone-500">Deposits are take-home pay. Your W-2 has the gross amount and what was withheld.</p>
          </section>

          <section className="card p-4" aria-label="Tax groups">
            <h2 className="mb-2 font-semibold">Possible deductions and credits</h2>
            <ul className="divide-y divide-stone-200 dark:divide-stone-800">
              {p.groups.map((g) => (
                <li key={g.id} className="py-2" aria-label={g.label}>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-medium">{g.label}</span>
                    <span className="tnum">{g.items.length ? money(g.total) : "–"}</span>
                  </div>
                  <p className="text-xs text-stone-500">
                    {g.categories.length ? `From: ${g.categories.join(", ")}.` : "No categories picked."} {g.hint}
                  </p>
                  <div className="mt-1 flex gap-3 text-sm print:hidden">
                    <button className="text-emerald-700 dark:text-emerald-400" onClick={() => setEditing(editing === g.id ? null : g.id)}>
                      {editing === g.id ? "Done" : "Pick categories"}
                    </button>
                    {g.items.length > 0 && (
                      <button
                        className="text-emerald-700 dark:text-emerald-400"
                        onClick={() => setOpen((s) => {
                          const n = new Set(s);
                          if (n.has(g.id)) n.delete(g.id);
                          else n.add(g.id);
                          return n;
                        })}
                      >
                        {open.has(g.id) ? "Hide" : "Show"} {g.items.length} transaction{g.items.length === 1 ? "" : "s"}
                      </button>
                    )}
                  </div>
                  {editing === g.id && (
                    <fieldset className="mt-2 grid grid-cols-1 gap-1 rounded-lg bg-stone-50 p-2 text-sm sm:grid-cols-2 print:hidden dark:bg-stone-800/60">
                      <legend className="sr-only">Categories in {g.label}</legend>
                      {allCats.map((c) => (
                        <label key={c} className="flex items-center gap-2">
                          <input type="checkbox" checked={g.categories.includes(c)} onChange={(e) => pickCat(g.id, c, e.target.checked)} />
                          {c}
                        </label>
                      ))}
                    </fieldset>
                  )}
                  {open.has(g.id) && (
                    <ul className="mt-2 text-sm">
                      {g.items.map((t, i) => (
                        <li key={t.id ?? i} className="flex gap-3 py-0.5">
                          <span className="w-14 shrink-0 text-stone-500">{shortDay(t.posted_on)}</span>
                          <span className="min-w-0 flex-1 truncate">{t.description}</span>
                          <span className="tnum shrink-0">{money(-t.amount)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <section className="card p-4" aria-label="Forms to gather">
            <h2 className="mb-2 font-semibold">Forms to gather</h2>
            <ul className="space-y-1.5 text-sm">
              {p.forms.map((f) => (
                <li key={f.key}>
                  <label className="flex items-start gap-2">
                    <input type="checkbox" className="mt-0.5" checked={checks.has(f.key)} onChange={(e) => tick(f.key, e.target.checked)} />
                    <span className={checks.has(f.key) ? "text-stone-500 line-through" : ""}>{f.label}</span>
                  </label>
                </li>
              ))}
            </ul>
          </section>

          {p.yearly.length > 0 && (
            <section className="card p-4" aria-label="Yearly bills">
              <h2 className="mb-2 font-semibold">Yearly bills</h2>
              <p className="mb-1 text-xs text-stone-500">Some can count, like property tax or the part of a car registration based on value.</p>
              <ul className="divide-y divide-stone-200 text-sm dark:divide-stone-800">
                {p.yearly.map((b) => (
                  <li key={b.name} className="flex justify-between gap-2 py-1.5">
                    <span>{b.name}</span>
                    <span className="tnum">{money(b.amount)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="card p-4" aria-label="Spending by category">
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <h2 className="font-semibold">Spending by category</h2>
              <span className="tnum font-semibold">{money(p.spent)}</span>
            </div>
            <table className="w-full text-sm">
              <tbody className="divide-y divide-stone-200 dark:divide-stone-800">
                {p.categories.map((c) => (
                  <tr key={c.category}>
                    <td className="py-1.5">{c.category}</td>
                    <td className="tnum py-1.5 text-right text-stone-500">{c.count}</td>
                    <td className="tnum py-1.5 text-right">{money(c.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <p className="text-xs text-stone-500">
            Worked out on this device from your own imports; nothing is sent to Claude. The CSV has every transaction with its tax group. Check anything that matters against your statements and forms.
          </p>
        </>
      )}
    </div>
  );
}
