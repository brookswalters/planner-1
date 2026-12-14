"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useData } from "@/components/DataProvider";
import { type HomeSettings, type UpkeepItem } from "@/lib/home";
import { supabaseBrowser } from "@/lib/supabase/client";

export type HomeData = { loaded: boolean; settings: HomeSettings | null; items: UpkeepItem[]; openTasks: Map<string, string> };
const EMPTY: HomeData = { loaded: false, settings: null, items: [], openTasks: new Map() };

/** Home upkeep + cleaning for the signed-in person. Reloads when Today's tasks change (finishing a Home task updates its item). */
export function useHome() {
  const [supabase] = useState(supabaseBrowser);
  const { userId, today, tasks, refresh } = useData();
  const [data, setData] = useState<HomeData>(EMPTY);
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (!userId) return;
    const n = ++seq.current;
    const [sR, iR, tR] = await Promise.all([
      supabase.from("home_settings").select("*").maybeSingle(),
      supabase.from("upkeep_items").select("*").eq("active", true).order("sort"),
      supabase.from("tasks").select("id, upkeep_id").not("upkeep_id", "is", null).in("status", ["todo", "doing"]),
    ]);
    if (n !== seq.current) return;
    setData({
      loaded: true,
      settings: (sR.data as HomeSettings | null) ?? null,
      items: (iR.data ?? []) as UpkeepItem[],
      openTasks: new Map(((tR.data ?? []) as { id: string; upkeep_id: string }[]).map((t) => [t.upkeep_id, t.id])),
    });
  }, [supabase, userId]);

  const homeKey = tasks
    .filter((t) => t.area === "home")
    .map((t) => t.id + t.status)
    .join();
  useEffect(() => {
    const t = setTimeout(load, 50);
    return () => clearTimeout(t);
  }, [load, homeKey]);

  /** After items change: make any due tasks now, then refresh Today and this page. */
  const sync = useCallback(async () => {
    await supabase.rpc("upkeep_tasks", { p_today: today });
    await Promise.all([refresh(), load()]);
  }, [supabase, today, refresh, load]);

  const done = useCallback(
    async (itemId: string) => {
      const { error } = await supabase.rpc("upkeep_done", { p_item: itemId, p_day: today });
      await Promise.all([refresh(), load()]);
      return error?.message ?? null;
    },
    [supabase, today, refresh, load],
  );

  return { ...data, supabase, userId, today, reload: load, sync, done };
}

export type HomeApi = ReturnType<typeof useHome>;
