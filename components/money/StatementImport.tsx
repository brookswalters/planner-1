"use client";
// Card statements from screenshots or a PDF: Claude reads only the files you pick here; the transactions
// then go through the normal import review. Offers to update the card's balance and due day.
import { useMemo, useRef, useState } from "react";
import { prepare } from "@/components/calendar/ScreenshotImport";
import { money, num, shortDay } from "@/lib/money";
import { statementAccount, statementCheck, statementCsv, statementSpending, type Statement } from "@/lib/statement";
import type { MoneyApi } from "./useMoney";

const toBase64 = (f: File) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(",")[1] ?? "");
    r.onerror = () => rej(new Error("Couldn't read that file."));
    r.readAsDataURL(f);
  });

/** "📄 Card statement" button: read the files, hand back CSV text for the review. */
export function StatementButton({ api, onRead }: { api: MoneyApi; onRead: (csv: string, s: Statement, label: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const read = async (list: FileList | null) => {
    const files = [...(list ?? [])].slice(0, 8);
    if (!files.length) return;
    setBusy(true);
    setError(null);
    try {
      const payload = await Promise.all(
        files.map(async (f) => (f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf") ? { data: await toBase64(f), mediaType: "application/pdf" } : await prepare(f))),
      );
      const res = await fetch("/api/money/statement", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ files: payload }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? "Couldn't read that statement.");
      const s = j.statement as Statement;
      const account = statementAccount(s, api.txns.map((t) => t.account));
      onRead(statementCsv(s, account), s, files.length === 1 ? files[0].name : `${files.length} files`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't read that statement.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button type="button" className="btn-outline" onClick={() => ref.current?.click()} disabled={busy}>
        {busy ? "Reading statement…" : "📄 Card statement (screenshots or PDF)"}
      </button>
      <input
        ref={ref}
        type="file"
        multiple
        accept="image/*,application/pdf,.pdf"
        className="hidden"
        aria-label="Statement files"
        onChange={(e) => {
          void read(e.target.files);
          e.target.value = "";
        }}
      />
      {error && <p className="basis-full rounded-lg bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
    </>
  );
}

/** What the statement says, and "Update {card}": balance as of the closing date, and the due day. */
export function StatementSummary({ api, s, cmp, setCmp }: { api: MoneyApi; s: Statement; cmp: string; setCmp: (a: string) => void }) {
  const cards = api.accounts.filter((a) => a.kind === "card");
  const guess = cards.find((a) => s.last4 && a.name.includes(s.last4)) ?? (cards.length === 1 ? cards[0] : null);
  const [acct, setAcct] = useState(guess?.id ?? "");
  const [msg, setMsg] = useState<string | null>(null);
  const update = async () => {
    const a = cards.find((c) => c.id === acct);
    if (!a || s.balance == null) return;
    const row: Record<string, unknown> = { balance: s.balance, as_of: s.period_end ?? new Date().toISOString().slice(0, 10) };
    if (s.due_date) row.due_day = Number(s.due_date.slice(8));
    const err = await api.run((sb) => sb.from("accounts").update(row).eq("id", a.id));
    setMsg(err ?? `${a.name} updated.`);
  };
  return (
    <div className="space-y-2 rounded-lg bg-stone-50 p-3 text-sm dark:bg-stone-900" aria-label="Statement">
      <p className="font-medium">
        {s.card ?? "Card"}
        {s.last4 ? ` …${s.last4}` : ""}
        {s.period_end ? ` · closed ${shortDay(s.period_end)}` : ""}
      </p>
      <p className="text-stone-600 dark:text-stone-400">
        {s.balance != null && <>Balance {money(s.balance, { cents: true })}</>}
        {s.min_due != null && <> · minimum {money(s.min_due, { cents: true })}</>}
        {s.due_date && <> · due {shortDay(s.due_date)}</>}
        {` · ${s.lines.length} transactions, ${money(statementSpending(s), { cents: true })} in purchases`}
      </p>
      {s.balance != null && cards.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <select className="input w-auto!" value={acct} onChange={(e) => setAcct(e.target.value)} aria-label="Card account to update">
            <option value="">Pick the card…</option>
            {cards.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button type="button" className="btn-outline" onClick={() => void update()} disabled={!acct}>
            Update balance{s.due_date ? " and due day" : ""}
          </button>
          {msg && (
            <span className="text-stone-500" role="status">
              {msg}
            </span>
          )}
        </div>
      )}
      <StatementCheck api={api} s={s} cmp={cmp} setCmp={setCmp} />
      <p className="text-xs text-stone-500">Only the files you picked were sent to Claude to read. Nothing is saved until you tap Add.</p>
    </div>
  );
}

/** Statement vs Life Hub for one card: what's matched, what's missing on each side, and whether purchases add up. */
function StatementCheck({ api, s, cmp, setCmp }: { api: MoneyApi; s: Statement; cmp: string; setCmp: (a: string) => void }) {
  const accounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of api.txns) if (t.account) counts.set(t.account, (counts.get(t.account) ?? 0) + 1);
    const names = [...counts.keys()].sort((a, b) => a.localeCompare(b));
    // Always offer the statement's own card name, and whatever is picked now.
    const own = statementAccount(s, [...counts.keys()]);
    return [...new Set([own, cmp, ...names].filter(Boolean))];
  }, [api.txns, cmp, s]);
  const c = useMemo(() => (cmp ? statementCheck(s, api.txns.map((t) => ({ ...t, amount: num(t.amount) })), cmp) : null), [s, api.txns, cmp]);
  if (!c) return null;
  const gap = Math.round((c.statementSpend - c.hereSpend) * 100) / 100;
  const none = c.matched === 0 && c.extra.length === 0;
  return (
    <section className="space-y-2 border-t border-stone-200 pt-2 dark:border-stone-800" aria-label="Statement check">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">Check against Life Hub</span>
        <select className="input w-auto! py-1 text-sm" value={cmp} onChange={(e) => setCmp(e.target.value)} aria-label="Account to check against">
          {accounts.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </div>
      {none ? (
        <p className="text-stone-600 dark:text-stone-400">
          Nothing from {shortDay(c.period.start)} to {shortDay(c.period.end)} under this account yet. If Rocket Money calls this card something else, pick it above.
        </p>
      ) : (
        <>
          <p className={c.missing.length || c.extra.length ? "" : "text-emerald-700 dark:text-emerald-400"}>
            {c.matched} of {c.total} statement transactions are already in Life Hub
            {!c.missing.length && !c.extra.length ? ". Everything lines up." : "."}
          </p>
          <p className="tnum text-stone-600 dark:text-stone-400">
            Purchases {shortDay(c.period.start)}–{shortDay(c.period.end)}: statement {money(c.statementSpend, { cents: true })} · Life Hub {money(c.hereSpend, { cents: true })}
            {Math.abs(gap) >= 1 && (
              <span className="text-amber-700 dark:text-amber-400">
                {" "}
                · {money(Math.abs(gap), { cents: true })} {gap > 0 ? "missing here" : "more here than on the statement"}
              </span>
            )}
          </p>
        </>
      )}
      {c.missing.length > 0 && !none && (
        <details open={c.missing.length <= 5}>
          <summary className="cursor-pointer">
            {c.missing.length} on the statement, not in Life Hub <span className="text-stone-500">· the import below adds them</span>
          </summary>
          <ul className="mt-1 space-y-0.5" aria-label="Missing from Life Hub">
            {c.missing.map((l, i) => (
              <li key={i} className="flex gap-2">
                <span className="w-14 shrink-0 text-stone-500">{shortDay(l.posted_on)}</span>
                <span className="min-w-0 flex-1 truncate">{l.description}</span>
                <span className="tnum shrink-0">{money(l.amount, { cents: true })}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {c.extra.length > 0 && (
        <details open={c.extra.length <= 5}>
          <summary className="cursor-pointer">
            {c.extra.length} in Life Hub, not on the statement{" "}
            <span className="text-stone-500">· a duplicate, still pending, or filed under the wrong card?</span>
          </summary>
          <ul className="mt-1 space-y-0.5" aria-label="Not on the statement">
            {c.extra.map((t, i) => (
              <li key={t.id ?? i} className="flex gap-2">
                <span className="w-14 shrink-0 text-stone-500">{shortDay(t.posted_on)}</span>
                <span className="min-w-0 flex-1 truncate">{t.description}</span>
                <span className="tnum shrink-0">{money(t.amount, { cents: true })}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
