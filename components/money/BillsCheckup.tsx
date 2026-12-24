"use client";
import { useMemo, useState } from "react";
import { Sheet } from "@/components/Sheet";
import { candidates, checkup, checkupMonths, type CheckRow } from "@/lib/bill-checkup";
import { hasRange, money, monthLabel, shortDay, type Recurring } from "@/lib/money";
import { merchantKey } from "@/lib/money-merchants";
import type { MoneyApi } from "./useMoney";

const cents = (n: number) => money(n, { cents: true });
const SEEN = "money-checkup-ok";

/** What the bill says: a set amount, a range, or "varies" for one with no amount yet. */
const says = (r: CheckRow) =>
  hasRange(r.bill) ? `${cents(r.expected[0])}–${cents(r.expected[1])}` : r.expected[1] > 0 ? cents(r.expected[1]) : "an amount that varies";

const LABEL: Record<CheckRow["status"], string> = {
  double: "Charged twice",
  higher: "Higher than the bill",
  lower: "Lower than the bill",
  missing: "Didn't show up",
  ok: "As expected",
  later: "Not due yet",
};

/** Bills → Bills checkup: each bill against what came out in your import that month. Worked out on this device. */
export function BillsCheckup({ api }: { api: MoneyApi }) {
  const latest = api.txns.reduce((m, t) => (t.posted_on > m ? t.posted_on : m), "");
  const through = api.settings?.last_import_through ?? latest;
  const months = through ? checkupMonths(through) : [];
  const [ym, setYm] = useState(months[0] ?? "");
  const [showOk, setShowOk] = useState(false);
  const [matching, setMatching] = useState<Recurring | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fine, setFine] = useState<string[]>(() => {
    try {
      return typeof window === "undefined" ? [] : JSON.parse(localStorage.getItem(SEEN) ?? "[]");
    } catch {
      return [];
    }
  });
  const rows = useMemo(() => (ym && through ? checkup(api.recurring, api.txns, ym, through) : []), [api.recurring, api.txns, ym, through]);
  if (!through || !rows.length) return null;

  const fineKey = (r: CheckRow) => `${r.bill.id}|${ym}|${r.status}|${r.charged}`;
  const problems = rows.filter((r) => !["ok", "later"].includes(r.status) && !fine.includes(fineKey(r)));
  const ok = rows.filter((r) => r.status === "ok" || fine.includes(fineKey(r)));
  const later = rows.filter((r) => r.status === "later");

  const save = async (id: string, patch: Partial<Recurring>) => setError(await api.run((sb) => sb.from("money_recurring").update(patch).eq("id", id)));
  const markFine = (r: CheckRow) => {
    const next = [...fine, fineKey(r)].slice(-300);
    localStorage.setItem(SEEN, JSON.stringify(next));
    setFine(next);
  };
  const update = (r: CheckRow) => {
    const each = Math.round((r.charged / Math.max(1, r.charges.length)) * 100) / 100;
    const sign = r.bill.kind === "income" ? 1 : -1;
    if (hasRange(r.bill))
      return save(r.bill.id, r.status === "higher" ? { amount_high: each } : { amount_low: each });
    return save(r.bill.id, { amount: sign * each });
  };

  return (
    <section className="card space-y-3 p-4" aria-label="Bills checkup">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">Bills checkup</h2>
        <select className="input w-auto! py-1.5! text-sm" value={ym} onChange={(e) => setYm(e.target.value)} aria-label="Checkup month">
          {months.map((m) => (
            <option key={m} value={m}>
              {monthLabel(m)}
            </option>
          ))}
        </select>
      </div>
      <p className="text-sm text-stone-500" role="status">
        {problems.length ? `${problems.length} to look at` : "Everything matches"} · {ok.length} as expected
        {later.length ? ` · ${later.length} not due yet` : ""}. From your import through {shortDay(through)}.
      </p>

      {problems.length > 0 && (
        <ul className="space-y-2">
          {problems.map((r) => (
            <li key={r.bill.id} className="space-y-1 rounded-lg bg-amber-50 p-3 dark:bg-amber-950" aria-label={`${r.bill.name}: ${LABEL[r.status]}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <strong className="[overflow-wrap:anywhere]">{r.bill.name}</strong>
                <span className="text-sm font-medium text-amber-800 dark:text-amber-300">{LABEL[r.status]}</span>
              </div>
              <p className="text-sm text-stone-700 dark:text-stone-300">
                {r.status === "missing" ? (
                  <>
                    Due {r.due.map(shortDay).join(", ")} for {says(r)}; no charge found. If the bank
                    names it differently, match it to a charge.
                  </>
                ) : (
                  <>
                    {r.charges.map((c) => `${cents(Math.abs(c.amount))} on ${shortDay(c.posted_on)}`).join(", ")}; the bill says{" "}
                    {says(r)}
                    {r.status === "double" ? ". Check with them for a refund." : "."}
                  </>
                )}
              </p>
              <div className="flex flex-wrap gap-2">
                {(r.status === "higher" || r.status === "lower") && (
                  <button className="btn-outline py-1! text-sm" onClick={() => void update(r)}>
                    {hasRange(r.bill) ? (r.status === "higher" ? "Raise the high end" : "Lower the low end") : `Update bill to ${cents(r.charged / Math.max(1, r.charges.length))}`}
                  </button>
                )}
                {r.status === "missing" && (
                  <button className="btn-outline py-1! text-sm" onClick={() => setMatching(r.bill)}>
                    Match a charge
                  </button>
                )}
                <button className="btn-ghost py-1! text-sm" onClick={() => markFine(r)}>
                  It&apos;s fine
                </button>
                {r.status === "missing" && (
                  <button className="btn-ghost py-1! text-sm" onClick={() => void save(r.bill.id, { match_key: "-" })}>
                    Don&apos;t check this bill
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {ok.length > 0 && (
        <div>
          <button className="text-sm text-stone-500 underline" onClick={() => setShowOk((s) => !s)}>
            {showOk ? "Hide" : "Show"} {ok.length} as expected
          </button>
          {showOk && (
            <ul className="mt-1 text-sm">
              {ok.map((r) => (
                <li key={r.bill.id} className="flex justify-between gap-2 border-b border-stone-100 py-1.5 dark:border-stone-800">
                  <span className="min-w-0 [overflow-wrap:anywhere]">✓ {r.bill.name}</span>
                  <span className="tnum shrink-0 text-stone-500">
                    {cents(r.charged)} · {r.charges.map((c) => shortDay(c.posted_on)).join(", ")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {error && <p className="text-sm text-red-700">{error}</p>}

      <Sheet open={!!matching} onClose={() => setMatching(null)} title={matching ? `Which charge is ${matching.name}?` : ""}>
        {matching && (
          <div className="space-y-2">
            <p className="text-sm text-stone-500">Charges in {monthLabel(ym)}, closest amount first. Pick one and future months match it too.</p>
            <ul className="divide-y divide-stone-100 dark:divide-stone-800">
              {candidates(matching, api.txns, ym).map((t) => (
                <li key={`${t.posted_on}${t.description}`}>
                  <button
                    className="flex w-full items-center justify-between gap-2 py-2 text-left"
                    onClick={async () => {
                      await save(matching.id, { match_key: merchantKey(t.description) });
                      setMatching(null);
                    }}
                  >
                    <span className="min-w-0">
                      <span className="block [overflow-wrap:anywhere]">{t.description}</span>
                      <span className="block text-xs text-stone-500">
                        {shortDay(t.posted_on)}
                        {t.account ? ` · ${t.account}` : ""}
                      </span>
                    </span>
                    <span className="tnum shrink-0">{cents(Math.abs(t.amount))}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Sheet>
    </section>
  );
}
