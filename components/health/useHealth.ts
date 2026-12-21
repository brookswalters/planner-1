"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useData } from "@/components/DataProvider";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Checkup } from "@/lib/checkups";
import type { HealthInfo, LogEntry, Med, Provider, Visit } from "@/lib/health";

export type HealthData = {
  loaded: boolean;
  /** False until the Health SQL update has run. */
  ready: boolean;
  providers: Provider[];
  visits: Visit[];
  meds: Med[];
  logs: LogEntry[];
  info: HealthInfo | null;
  checkups: Checkup[];
  /** False until the check-ups SQL update has run. */
  checkupsReady: boolean;
  /** Doctors with an open "Book a checkup" task. */
  checkupTasks: string[];
};
const EMPTY: HealthData = { loaded: false, ready: true, providers: [], visits: [], meds: [], logs: [], info: null, checkups: [], checkupsReady: true, checkupTasks: [] };
const num = (v: unknown) => (v == null ? null : Number(v));

/** Everything on the Health page. Owner-only; never cached on the device or sent to Claude. Reloads when the planner's tasks change, since finishing a dose task on Today updates a med. */
export function useHealth() {
  const supabase = supabaseBrowser();
  const { userId, today, tasksVersion, refresh, profile } = useData();
  const [data, setData] = useState<HealthData>(EMPTY);
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (!userId) return;
    const n = ++seq.current;
    const [pR, vR, mR, lR, iR, cR, tR] = await Promise.all([
      supabase.from("health_providers").select("*").order("sort").order("created_at"),
      supabase.from("health_visits").select("id, provider_id, visit_on, visit_time, reason, notes, task_id").order("visit_on", { ascending: false }).limit(500),
      supabase.from("health_meds").select("*").order("created_at"),
      supabase.from("health_logs").select("*").order("day", { ascending: false }).order("created_at", { ascending: false }).limit(500),
      supabase.from("health_info").select("allergies, conditions, surgeries, blood_type, insurance, emergency, notes").maybeSingle(),
      supabase.from("health_checkups").select("id, name, every_months, last_on, notes").order("created_at"),
      supabase.from("tasks").select("health_provider_id").eq("health_task", "checkup").in("status", ["todo", "doing"]),
    ]);
    if (n !== seq.current) return;
    if (pR.error && /health_providers/.test(pR.error.message)) return setData({ ...EMPTY, loaded: true, ready: false });
    setData({
      loaded: true,
      ready: true,
      providers: (pR.data ?? []) as Provider[],
      visits: ((vR.data ?? []) as Visit[]).map((v) => ({ ...v, visit_time: v.visit_time ? v.visit_time.slice(0, 5) : null })),
      meds: (mR.data ?? []) as Med[],
      logs: ((lR.data ?? []) as LogEntry[]).map((e) => ({ ...e, weight_lbs: num(e.weight_lbs), temp_f: num(e.temp_f) })),
      info: (iR.data as HealthInfo | null) ?? null,
      checkups: (cR.data ?? []) as Checkup[],
      checkupsReady: !cR.error,
      checkupTasks: ((tR.data ?? []) as { health_provider_id: string | null }[]).map((t) => t.health_provider_id).filter((x): x is string => !!x),
    });
  }, [supabase, userId]);

  useEffect(() => {
    const t = setTimeout(load, 50);
    return () => clearTimeout(t);
  }, [load, tasksVersion]);

  /** After a med, visit or doctor changes: make any due Health tasks, then refresh Today and this page. */
  const sync = useCallback(async () => {
    await supabase.rpc("health_due_tasks", { p_today: today });
    await Promise.all([refresh(), load()]);
  }, [supabase, today, refresh, load]);

  return { ...data, reload: load, sync, supabase, userId, today, name: profile?.display_name ?? null };
}
export type HealthApi = ReturnType<typeof useHealth>;
