"use client";
import { useMemo, useRef, useState } from "react";
import { Sheet } from "@/components/Sheet";
import { NEAR_DAYS, money, nearMatches, num, parseTransactionsCsv, shortDay, type Txn } from "@/lib/money";
import { applyRules } from "@/lib/money-merchants";
import { reconcile, statementAccount, type Statement } from "@/lib/statement";
import { StatementButton, StatementSummary } from "./StatementImport";
import type { MoneyApi } from "./useMoney";

/**
 * Rocket Money → "Export transactions" (CSV), or any bank CSV with date / description / amount.
 * Shows what it read before anything is saved. Rows already here (same key) are skipped; rows that look
 * like one you have (same amount and account, a different name or a date up to a few days off, as when a
 * pending charge posts later) start unchecked.
 */
export function ImportSheet({ api, open, onClose, onDone }: { api: MoneyApi; open: boolean; onClose: () => void; onDone?: (n: number) => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Import transactions" wide>
      {open && <ImportForm api={api} onClose={onClose} onDone={onDone} />}
    </Sheet>
  );
}

export function ImportForm({ api, onClose, onDone, compact }: { api: MoneyApi; onClose?: () => void; onDone?: (n: number) => void; compact?: boolean }) {
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState("");
  const [flip, setFlip] = useState(false);
  const [off, setOff] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [stmt, setStmt] = useState<Statement | null>(null);
  // Which of your accounts the statement is checked against (Rocket Money may name the card differently).
  const [cmp, setCmp] = useState("");

  // Your category rules apply before you see the rows.
  const parsed = useMemo(() => {
    const p = text.trim() ? parseTransactionsCsv(text, { flip }) : null;
    return p ? { ...p, rows: applyRules(p.rows, api.merchants) } : null;
  }, [text, flip, api.merchants]);

  // Compare against what's already saved (the last 13 months the page has loaded, plus a direct check on save).
  const review = useMemo(() => {
    if (!parsed) return null;
    const keys = new Set(api.txns.map((t) => t.import_key).filter(Boolean));
    const loose = new Set(api.txns.map((t) => `${t.posted_on}|${num(t.amount).toFixed(2)}|${(t.account ?? "").toLowerCase()}`));
    // From a statement: also catch ones you have with a slightly different date or name (same card, same amount).
    const fuzzy =
      stmt && cmp
        ? new Set(
            reconcile(
              parsed.rows,
              api.txns.filter((t) => (t.account ?? "") === cmp).map((t) => ({ ...t, amount: num(t.amount) })),
            ).pairs.map((p) => p[0]),
          )
        : new Set<number>();
    const firm = parsed.rows.map((t, i) => keys.has(t.import_key) || loose.has(`${t.posted_on}|${num(t.amount).toFixed(2)}|${(t.account ?? "").toLowerCase()}`) || fuzzy.has(i));
    // A pending charge can post a day or few later under a new date: same card and amount nearby counts too.
    const near = nearMatches(parsed.rows, api.txns, new Set(firm.flatMap((f, i) => (f ? [i] : []))));
    return parsed.rows.map((t, i) => ({
      t,
      have: keys.has(t.import_key),
      maybe: !keys.has(t.import_key) && (firm[i] || near.has(i)),
      near: near.get(i) ?? null,
    }));
  }, [parsed, api.txns, stmt, cmp]);

  const fresh = review?.filter((r) => !r.have) ?? [];
  const chosen = review ? review.map((r, i) => ({ ...r, i })).filter((r) => !r.have && !(r.maybe ? !off.has(-r.i - 1) : off.has(r.i))) : [];
  const spent = chosen.filter((r) => r.t.amount < 0).reduce((s, r) => s - r.t.amount, 0);
  const inflow = chosen.filter((r) => r.t.amount > 0).reduce((s, r) => s + r.t.amount, 0);

  const toggle = (i: number, maybe: boolean) => {
    // For "maybe" rows the default is off, so the set records the ones switched on (stored as -i-1).
    const k = maybe ? -i - 1 : i;
    setOff((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  };

  // Remember this import (when, how many rows, the newest charge in the file) for "Up to date?".
  const remember = async (added: number) => {
    if (!api.settings || !parsed) return;
    const through = parsed.rows.reduce<string | null>((m, t) => (!m || t.posted_on > m ? t.posted_on : m), null);
    await api.supabase
      .from("money_settings")
      .update({ last_import_at: new Date().toISOString(), last_import_rows: added, last_import_through: through, updated_at: new Date().toISOString() })
      .eq("user_id", api.settings.user_id);
  };
  const upToDate = async () => {
    setBusy(true);
    await remember(0);
    await api.reload();
    setBusy(false);
    setResult("Nothing new in this file. You're up to date.");
    setText("");
  };

  const save = async () => {
    if (!chosen.length) return;
    setBusy(true);
    setError(null);
    const rows: Txn[] = chosen.map((r) => r.t);
    let added = 0;
    for (let i = 0; i < rows.length; i += 500) {
      const { data, error } = await api.supabase
        .from("transactions")
        .upsert(rows.slice(i, i + 500), { onConflict: "user_id,import_key", ignoreDuplicates: true })
        .select("id");
      if (error) {
        setError(error.message);
        setBusy(false);
        return;
      }
      added += data?.length ?? 0;
    }
    await remember(added);
    await api.reload();
    setBusy(false);
    setResult(`Added ${added} transaction${added === 1 ? "" : "s"}.`);
    setText("");
    setOff(new Set());
    onDone?.(added);
  };

  return (
    <div className="space-y-3">
      {!compact && (
        <p className="text-sm text-stone-500">
          In Rocket Money: Transactions → Export (CSV). Bank exports with date, description and amount columns work too. Nothing is saved until you tap Add.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-outline" onClick={() => fileRef.current?.click()}>
          Choose CSV file
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".csv,text/csv,.txt"
          className="hidden"
          aria-label="CSV file"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            setFileName(f.name);
            setStmt(null);
            setResult(null);
            setOff(new Set());
            setText(await f.text());
            e.target.value = "";
          }}
        />
        <StatementButton
          api={api}
          onRead={(csv, st, label) => {
            setStmt(st);
            setCmp(statementAccount(st, api.txns.map((x) => x.account)));
            setFileName(label);
            setResult(null);
            setOff(new Set());
            setText(csv);
          }}
        />
        {fileName && <span className="self-center text-sm text-stone-500">{fileName}</span>}
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-stone-500">Or paste CSV text</summary>
        <textarea className="input mt-2 min-h-24 font-mono text-xs" value={text} onChange={(e) => setText(e.target.value)} aria-label="CSV text" />
      </details>

      {text.trim() && !parsed && (
        <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
          Couldn&apos;t find date, description and amount columns in that file.
        </p>
      )}

      {stmt && text && <StatementSummary api={api} s={stmt} cmp={cmp} setCmp={setCmp} />}

      {parsed && review && (
        <div className="space-y-2">
          <p className="text-sm">
            <span className="font-medium">{parsed.format === "rocket" ? "Rocket Money export" : "CSV"}</span>: {parsed.rows.length} rows
            {review.length - fresh.length > 0 && <>, {review.length - fresh.length} already here</>}
            {parsed.skipped > 0 && <>, {parsed.skipped} skipped (ignored in Rocket Money or unreadable)</>}.
          </p>
          {review.some((r) => r.maybe) && (
            <p className="text-sm text-amber-800 dark:text-amber-300">
              {review.filter((r) => r.maybe).length === 1 ? "1 looks like one you have" : `${review.filter((r) => r.maybe).length} look like ones you have`} (same card and amount, within {NEAR_DAYS} days, like a pending
              charge that posted later). {review.filter((r) => r.maybe).length === 1 ? "It starts" : "They start"} unticked; tick any that are really new.
            </p>
          )}
          <p className="text-sm" aria-live="polite">
            Adding <span className="font-semibold">{chosen.length}</span>: {money(spent)} out, {money(inflow)} in.{" "}
            <label className="ml-1 inline-flex items-center gap-1 text-stone-500">
              <input type="checkbox" checked={flip} onChange={(e) => setFlip(e.target.checked)} /> Spending shows as money in? Flip signs
            </label>
          </p>
          <ul className="max-h-72 divide-y divide-stone-200 overflow-y-auto rounded-xl border border-stone-200 text-sm dark:divide-stone-800 dark:border-stone-800" aria-label="Rows to import">
            {review.map((r, i) => {
              const on = !r.have && (r.maybe ? off.has(-i - 1) : !off.has(i));
              return (
                <li key={r.t.import_key} className={`flex items-center gap-2 px-3 py-2 ${r.have ? "opacity-40" : ""}`}>
                  <input type="checkbox" className="h-4 w-4 shrink-0" checked={on} disabled={r.have} onChange={() => toggle(i, r.maybe)} aria-label={`Import ${r.t.description}`} />
                  <span className="w-14 shrink-0 text-stone-500">{shortDay(r.t.posted_on)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">
                      {r.t.description}
                      <span className="text-stone-500"> · {r.t.category}</span>
                      {r.have && <span className="text-stone-500"> · already here</span>}
                    </span>
                    {r.maybe && (
                      <span className="block text-xs text-amber-700 dark:text-amber-400">
                        Looks like one you have{r.near ? ` (${shortDay(r.near.posted_on)}${r.near.description.trim().toLowerCase() !== r.t.description.trim().toLowerCase() ? `, “${r.near.description}”` : ""})` : ""}
                      </span>
                    )}
                  </span>
                  <span className={`tnum shrink-0 ${r.t.amount > 0 ? "text-emerald-700 dark:text-emerald-400" : ""}`}>{money(r.t.amount)}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {error && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
      {result && (
        <p className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" role="status">
          {result}
        </p>
      )}
      <div className="flex gap-2">
        {onClose && (
          <button type="button" className="btn-outline ml-auto" onClick={onClose}>
            {result ? "Done" : "Cancel"}
          </button>
        )}
        {review && !fresh.length && api.settings && (
          <button type="button" className={`btn-primary ${onClose ? "" : "ml-auto"}`} onClick={upToDate} disabled={busy}>
            Nothing new: mark up to date
          </button>
        )}
        <button type="button" className={`btn-primary ${onClose ? "" : "ml-auto"} ${review && !fresh.length && api.settings ? "hidden" : ""}`} onClick={save} disabled={busy || !chosen.length}>
          {busy ? "Adding…" : `Add ${chosen.length || ""}`.trim()}
        </button>
      </div>
    </div>
  );
}

