"use client";
import { useCallback, useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import type { Checkin } from "@/lib/habits";
import { supabaseBrowser } from "@/lib/supabase/client";
import { addDays } from "@/lib/time";

/** Your mood & energy check-ins for the last `days` days. Owner-only; never sent to Claude. */
export function useCheckins(days = 120) {
  const [supabase] = useState(supabaseBrowser);
  const { userId, today } = useData();
  const [rows, setRows] = useState<Checkin[] | null>(null);
  const [ready, setReady] = useState(true);
  const load = useCallback(async () => {
    if (!userId) return;
    const { data, error } = await supabase.from("checkins").select("day, mood, energy, note").gte("day", addDays(today, -days)).order("day");
    if (error && /checkins/.test(error.message)) return setReady(false);
    setRows((data ?? []) as Checkin[]);
  }, [supabase, userId, today, days]);
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);
  const save = useCallback(
    async (day: string, patch: Partial<Omit<Checkin, "day">>) => {
      setRows((r) => {
        const list = r ?? [];
        const old = list.find((x) => x.day === day) ?? { day, mood: null, energy: null, note: null };
        return [...list.filter((x) => x.day !== day), { ...old, ...patch }].sort((a, b) => a.day.localeCompare(b.day));
      });
      const { error } = await supabase.from("checkins").upsert({ user_id: userId, day, ...patch, updated_at: new Date().toISOString() }, { onConflict: "user_id,day" });
      if (error) await load();
      return error?.message ?? null;
    },
    [supabase, userId, load],
  );
  return { rows, ready, today, save, load, supabase };
}
