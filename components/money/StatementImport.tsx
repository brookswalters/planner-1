"use client";
// Card statements from screenshots or a PDF: Claude reads only the files you pick here; the transactions
// then go through the normal import review. Offers to update the card's balance and due day.
import { useRef, useState } from "react";
import { prepare } from "@/components/calendar/ScreenshotImport";
import { money, shortDay } from "@/lib/money";
import { statementAccount, statementCsv, statementSpending, type Statement } from "@/lib/statement";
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
export function StatementSummary({ api, s }: { api: MoneyApi; s: Statement }) {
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
      <p className="text-xs text-stone-500">Only the files you picked were sent to Claude to read. Nothing is saved until you tap Add.</p>
    </div>
  );
}
