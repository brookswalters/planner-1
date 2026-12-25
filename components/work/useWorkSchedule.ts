"use client";
import { useCallback, useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { supabaseBrowser } from "@/lib/supabase/client";
import { DEFAULT_SCHEDULE, type WorkSchedule } from "@/lib/workday";

const COLS =
  "work_start, work_end, lunch_at, lunch_min, oncall_every_weeks, oncall_next, oncall_start, patch_every_months, patch_nth, patch_weekday, patch_next, patch_start, patch_end, patch_dates";
// Swaps arrived later: read them separately so the page still works before their SQL is run.
const SWAPS = "oncall_skip, oncall_extra";

/** Your work hours and rotations (Work → Schedule). `ready` is false until the work schedule SQL has been run. */
export function useWorkSchedule() {
  const { userId } = useData();
  const [supabase] = useState(supabaseBrowser);
  const [s, setS] = useState<WorkSchedule>(DEFAULT_SCHEDULE);
  const [swaps, setSwaps] = useState(false);
  const [state, setState] = useState<{ loaded: boolean; ready: boolean; saved: boolean }>({ loaded: false, ready: true, saved: false });
  const load = useCallback(async () => {
    if (!userId) return;
    const { data, error } = await supabase.from("work_settings").select(COLS).maybeSingle();
    if (error) return setState({ loaded: true, ready: !/column|work_start/.test(error.message), saved: false });
    const sw = await supabase.from("work_settings").select(SWAPS).maybeSingle();
    setS({ ...DEFAULT_SCHEDULE, ...((data ?? {}) as Partial<WorkSchedule>), ...(sw.error ? {} : ((sw.data ?? {}) as Partial<WorkSchedule>)) });
    setSwaps(!sw.error);
    setState({ loaded: true, ready: true, saved: !!data });
  }, [supabase, userId]);
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);
  const save = useCallback(
    async (patch: Partial<WorkSchedule>) => {
      const { error } = await supabase.from("work_settings").upsert({ ...patch, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
      await load();
      return error?.message ?? null;
    },
    [supabase, load],
  );
  return { s, ...state, swaps, save };
}
