"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useData } from "@/components/DataProvider";
import { isCarBill, type Car, type CarItem, type CarLog } from "@/lib/car";
import { supabaseBrowser } from "@/lib/supabase/client";

export type CarBill = { name: string; amount: number; share: number | null };
type Data = { loaded: boolean; ready: boolean; cars: Car[]; items: CarItem[]; logs: CarLog[]; bills: CarBill[] };
const EMPTY: Data = { loaded: false, ready: true, cars: [], items: [], logs: [], bills: [] };
const num = (v: unknown) => (v == null ? null : Number(v));

/** Everything on the Car page. Owner-only; never sent to Claude. Reloads when the planner's tasks change. */
export function useCar() {
  const supabase = supabaseBrowser();
  const { userId, today, tasksVersion, refresh } = useData();
  const [data, setData] = useState<Data>(EMPTY);
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (!userId) return;
    const n = ++seq.current;
    const [cR, iR, lR, bR] = await Promise.all([
      supabase.from("cars").select("*").order("sort").order("created_at"),
      supabase.from("car_items").select("*").order("sort").order("created_at"),
      supabase.from("car_logs").select("*").order("day", { ascending: false }).order("created_at", { ascending: false }).limit(500),
      supabase.from("money_recurring").select("name, amount, share, category").eq("active", true),
    ]);
    if (n !== seq.current) return;
    if (cR.error && /cars/.test(cR.error.message)) return setData({ ...EMPTY, loaded: true, ready: false });
    setData({
      loaded: true,
      ready: true,
      cars: (cR.data ?? []) as Car[],
      items: (iR.data ?? []) as CarItem[],
      logs: ((lR.data ?? []) as CarLog[]).map((l) => ({ ...l, cost: num(l.cost) })),
      bills: ((bR.data ?? []) as { name: string; amount: number; share: number | null; category: string | null }[])
        .filter(isCarBill)
        .map((b) => ({ name: b.name, amount: Number(b.amount), share: num(b.share) })),
    });
  }, [supabase, userId]);

  useEffect(() => {
    const t = setTimeout(load, 50);
    return () => clearTimeout(t);
  }, [load, tasksVersion]);

  /** After schedules change: make or clear due Car tasks, then refresh Today and this page. */
  const sync = useCallback(async () => {
    await supabase.rpc("car_due_tasks", { p_today: today });
    await Promise.all([refresh(), load()]);
  }, [supabase, today, refresh, load]);

  return { ...data, reload: load, sync, supabase, userId, today, setData };
}
export type CarApi = ReturnType<typeof useCar>;
