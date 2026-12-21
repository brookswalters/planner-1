"use client";
import { useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { dollars, limitState, summarize, tokens, type ClaudeLimit, type UsageRow } from "@/lib/claude-usage";
import { TZ, todayCT } from "@/lib/time";

const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ });
const dayOf = (iso: string) => dayFmt.format(new Date(iso));

/** Settings → Claude usage: tokens and an estimated cost, today and this month, by feature. */
export function ClaudeUsageCard() {
  const [rows, setRows] = useState<UsageRow[] | null>(null);
  const [missing, setMissing] = useState(false);
  const today = todayCT();

  useEffect(() => {
    const t = setTimeout(async () => {
      // Enough for this month and the last 14 days.
      const since = new Date(Date.parse(today.slice(0, 7) + "-01T00:00:00Z") - 16 * 864e5).toISOString();
      const { data, error } = await supabaseBrowser()
        .from("claude_usage")
        .select("at, feature, model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens")
        .gte("at", since)
        .order("at", { ascending: false })
        .limit(5000);
      if (error) setMissing(true);
      setRows((data ?? []) as UsageRow[]);
    }, 0);
    return () => clearTimeout(t);
  }, [today]);

  const s = useMemo(() => (rows ? summarize(rows, today, dayOf) : null), [rows, today]);
  const max = s ? Math.max(...s.days.map((d) => d.cost), 0) : 0;

  return (
    <section className="card space-y-3 p-4" aria-label="Claude usage">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">Claude usage</h2>
      {missing ? (
        <p className="text-sm text-stone-500">
          Run <code>supabase/migrations/20270203000000_claude_usage.sql</code> in Supabase to start counting.
        </p>
      ) : !s ? (
        <p className="text-sm text-stone-500">Loading…</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            {(
              [
                ["Today", s.today],
                ["This month", s.month],
              ] as const
            ).map(([label, t]) => (
              <div key={label} className="rounded-xl bg-stone-50 p-3 dark:bg-stone-800/60">
                <p className="text-xs uppercase tracking-wide text-stone-500">{label}</p>
                <p className="tnum text-2xl font-semibold">{dollars(t.cost)}</p>
                <p className="tnum text-xs text-stone-500">
                  {t.calls} {t.calls === 1 ? "call" : "calls"} · {tokens(t.input)} in · {tokens(t.output)} out
                </p>
              </div>
            ))}
          </div>

          <LimitBox cost={s.month.cost} />

          {s.features.length > 0 ? (
            <table className="w-full text-sm" aria-label="This month by feature">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-stone-500">
                  <th className="pb-1 font-medium">This month</th>
                  <th className="pb-1 text-right font-medium">Calls</th>
                  <th className="pb-1 text-right font-medium">Tokens</th>
                  <th className="pb-1 text-right font-medium">Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {s.features.map((f) => (
                  <tr key={f.feature}>
                    <td className="py-1.5">{f.label}</td>
                    <td className="tnum py-1.5 text-right">{f.calls}</td>
                    <td className="tnum py-1.5 text-right">{tokens(f.input + f.output)}</td>
                    <td className="tnum py-1.5 text-right">{dollars(f.cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-sm text-stone-500">No Claude calls yet this month.</p>
          )}

          {max > 0 && (
            <div>
              <p className="mb-1 text-xs text-stone-500">Last 14 days</p>
              <div className="flex h-12 items-end gap-0.5" role="img" aria-label="Cost per day, last 14 days">
                {s.days.map((d) => (
                  <div
                    key={d.day}
                    title={`${d.day}: ${dollars(d.cost)}`}
                    className="flex-1 rounded-t-sm bg-emerald-600/80"
                    style={{ height: `${Math.max(d.cost ? 6 : 2, (d.cost / max) * 100)}%`, opacity: d.cost ? 1 : 0.25 }}
                  />
                ))}
              </div>
            </div>
          )}

          <p className="text-xs text-stone-500">
            Cost is an estimate from list prices{s.month.unpriced ? ` (${s.month.unpriced} calls on a model without a price aren't counted)` : ""}. Only the token counts are kept here, never
            what was sent. Your Anthropic Console has the exact bill.
          </p>
        </>
      )}
    </section>
  );
}

/** Your monthly limit: a bar for this month's estimate, and an optional pause when it's reached. */
function LimitBox({ cost }: { cost: number }) {
  const [set, setSet] = useState<ClaudeLimit | null>(null);
  const [missing, setMissing] = useState(false);
  const [draft, setDraft] = useState("");
  const [pause, setPause] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(async () => {
      const { data, error } = await supabaseBrowser().from("claude_settings").select("monthly_limit, pause_at_limit").maybeSingle();
      if (error) return setMissing(true);
      const v = (data ?? { monthly_limit: null, pause_at_limit: false }) as ClaudeLimit;
      setSet(v);
      setDraft(v.monthly_limit ? String(Number(v.monthly_limit)) : "");
      setPause(v.pause_at_limit);
    }, 0);
    return () => clearTimeout(t);
  }, []);
  if (missing)
    return (
      <p className="text-sm text-stone-500">
        Run <code>supabase/migrations/20270204000000_claude_limit.sql</code> in Supabase to set a monthly limit.
      </p>
    );
  if (!set) return null;
  const st = limitState(cost, set.monthly_limit);
  const n = Number(draft);
  const bad = draft.trim() !== "" && (!Number.isFinite(n) || n <= 0 || n > 100000);
  const changed = (draft.trim() === "" ? null : n) !== (set.monthly_limit == null ? null : Number(set.monthly_limit)) || pause !== set.pause_at_limit;
  const save = async () => {
    const v = { monthly_limit: draft.trim() === "" ? null : Math.round(n * 100) / 100, pause_at_limit: draft.trim() === "" ? false : pause };
    const { error } = await supabaseBrowser().from("claude_settings").upsert({ ...v, updated_at: new Date().toISOString() });
    setMsg(error ? "Couldn't save. Try again." : "Saved.");
    if (!error) {
      setSet(v);
      setPause(v.pause_at_limit);
    }
  };
  return (
    <div className="space-y-2 rounded-xl border border-stone-200 p-3 dark:border-stone-800" role="group" aria-label="Monthly limit">
      {st && (
        <div>
          <div className="mb-1 flex justify-between text-sm">
            <span>
              {dollars(cost)} of {dollars(st.limit)} this month
            </span>
            <span className={`tnum ${st.level === "over" ? "text-red-700 dark:text-red-400" : st.level === "near" ? "text-amber-700 dark:text-amber-400" : "text-stone-500"}`}>{st.pct}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-stone-100 dark:bg-stone-800" role="progressbar" aria-label="Share of monthly limit used" aria-valuenow={Math.min(st.pct, 100)} aria-valuemin={0} aria-valuemax={100}>
            <div className={`h-full ${st.level === "over" ? "bg-red-600" : st.level === "near" ? "bg-amber-500" : "bg-emerald-600"}`} style={{ width: `${Math.min(100, st.used * 100)}%` }} />
          </div>
          {st.level === "over" && set.pause_at_limit && <p className="mt-1 text-sm text-red-700 dark:text-red-400">Claude features are paused until the 1st.</p>}
        </div>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-sm">
          <span className="block text-xs text-stone-500">Monthly limit ($)</span>
          <input
            className="input w-28!"
            inputMode="decimal"
            placeholder="None"
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              setMsg(null);
            }}
          />
        </label>
        <button className="btn-outline" disabled={bad || !changed} onClick={save}>
          Save limit
        </button>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          checked={pause}
          disabled={draft.trim() === ""}
          onChange={(e) => {
            setPause(e.target.checked);
            setMsg(null);
          }}
        />
        <span>Pause Claude features when I hit it (until the 1st)</span>
      </label>
      <p className="text-xs text-stone-500">Today gives you a heads-up at 80%.{bad ? " Enter a dollar amount above 0." : ""}</p>
      {msg && (
        <p className="text-sm" role="status">
          {msg}
        </p>
      )}
    </div>
  );
}
