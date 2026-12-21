"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useData } from "@/components/DataProvider";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Merchant } from "@/lib/money-merchants";
import { alertUpdates, findAlerts } from "@/lib/money-alerts";
import { addMonths, num, type Account, type Budget, type Entry, type MoneyGoal, type MoneySettings, type Recurring, type Txn } from "@/lib/money";

export type MoneyData = {
  loaded: boolean;
  settings: MoneySettings | null;
  accounts: Account[];
  recurring: Recurring[];
  entries: Entry[]; // still on the forecast (not settled)
  txns: Txn[]; // last 13 months
  budgets: Budget[];
  goals: MoneyGoal[];
  merchants: Merchant[]; // category rules and "not a subscription"
};
const EMPTY: MoneyData = { loaded: false, settings: null, accounts: [], recurring: [], entries: [], txns: [], budgets: [], goals: [], merchants: [] };

const numify = <T extends object>(rows: T[] | null, keys: (keyof T)[]): T[] =>
  (rows ?? []).map((r) => {
    const o = { ...r } as Record<string, unknown>;
    for (const k of keys) if (o[k as string] != null) o[k as string] = num(o[k as string]);
    return o as T;
  });

/** Everything on the Money page. Owner-only in the database; nothing here is cached on the device. */
export function useMoney() {
  const supabase = supabaseBrowser();
  const { userId, today, tasks } = useData();
  const [data, setData] = useState<MoneyData>(EMPTY);
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (!userId) return;
    const n = ++seq.current;
    const since = addMonths(today.slice(0, 7), -12) + "-01";
    const [s, a, r, e, t, b, g, m] = await Promise.all([
      supabase.from("money_settings").select("*").maybeSingle(),
      supabase.from("accounts").select("*").eq("archived", false).order("sort").order("name"),
      supabase.from("money_recurring").select("*").eq("active", true).order("created_at"),
      supabase.from("money_entries").select("*").eq("settled", false).order("on_date").order("created_at"),
      supabase.from("transactions").select("*").gte("posted_on", since).order("posted_on", { ascending: false }).limit(5000),
      supabase.from("budgets").select("*").order("monthly", { ascending: false }),
      supabase.from("money_goals").select("*").order("created_at"),
      supabase.from("money_merchants").select("key, category, not_sub").order("key"),
    ]);
    if (n !== seq.current) return;
    const st = s.data as MoneySettings | null;
    const txns = numify(t.data as Txn[], ["amount"]);
    // Keep the stored "charge to check" flags in step (Today counts those without loading every transaction).
    void (async () => {
      for (const [kind, ids] of alertUpdates(txns, findAlerts(txns, today), today))
        for (let i = 0; i < ids.length; i += 200) await supabase.from("transactions").update({ alert: kind }).in("id", ids.slice(i, i + 200));
    })();
    setData({
      loaded: true,
      settings: st ? { ...st, cushion: num(st.cushion) } : null,
      accounts: numify(a.data as Account[], ["balance", "credit_limit", "apr"]),
      recurring: numify(r.data as Recurring[], ["amount", "share"]),
      entries: numify(e.data as Entry[], ["amount"]),
      txns,
      budgets: numify(b.data as Budget[], ["monthly"]),
      goals: numify(g.data as MoneyGoal[], ["target", "saved", "per_paycheck"]),
      merchants: (m.data ?? []) as Merchant[],
    });
  }, [supabase, userId, today]);

  // Reload when today's tasks change: finishing a "Pay ..." task clears its entry.
  const doneKey = tasks
    .filter((t) => t.money_entry_id)
    .map((t) => t.id + t.status)
    .join();
  useEffect(() => {
    // Loading from the database on open and when Money tasks change.
    void load();
  }, [load, doneKey]);

  /** Run a write, then reload. Returns the error message, if any. */
  const run = useCallback(
    async (fn: (sb: typeof supabase) => PromiseLike<{ error: { message: string } | null }>) => {
      const { error } = await fn(supabase);
      await load();
      return error?.message ?? null;
    },
    [supabase, load],
  );

  const checking = data.accounts.find((a) => a.id === data.settings?.checking_account_id) ?? data.accounts.find((a) => a.kind === "checking") ?? null;

  return { ...data, checking, reload: load, run, supabase };
}
export type MoneyApi = ReturnType<typeof useMoney>;
