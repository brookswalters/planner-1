"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useData } from "@/components/DataProvider";
import { supabaseBrowser } from "@/lib/supabase/client";
import { isGymBill, type Exercise, type GymSet, type Routine, type Workout } from "@/lib/gym";

export type GymBill = { name: string; amount: number; share: number | null; split_with: string | null };
type Data = {
  loaded: boolean;
  /** False until the Gym SQL update has run. */
  ready: boolean;
  goal: number;
  /** When Apple Fitness last sent a workout. */
  appleLast: string | null;
  exercises: Exercise[];
  routines: Routine[];
  workouts: Workout[];
  sets: GymSet[];
  bill: GymBill | null;
};
const EMPTY: Data = { loaded: false, ready: true, goal: 3, appleLast: null, exercises: [], routines: [], workouts: [], sets: [], bill: null };

/** Everything on the Gym page. Owner-only; never sent to Claude. Reloads when the planner's tasks change (finishing a Gym task logs the workout). */
export function useGym({ full = true }: { full?: boolean } = {}) {
  const supabase = supabaseBrowser();
  const { userId, today, tasksVersion, refresh } = useData();
  const [data, setData] = useState<Data>(EMPTY);
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (!userId) return;
    const n = ++seq.current;
    const since = new Date(Date.now() - 400 * 86_400_000).toISOString().slice(0, 10);
    const [gR, eR, rR, wR, sR, bR] = await Promise.all([
      supabase.from("gym_settings").select("*").maybeSingle(),
      supabase.from("gym_exercises").select("id, name, kind").order("name"),
      supabase.from("gym_routines").select("id, name, weekdays, start_time, exercise_ids, active, sort").order("sort").order("created_at"),
      supabase.from("gym_workouts").select("*").gte("day", full ? since : "1900-01-01").order("day", { ascending: false }).order("created_at", { ascending: false }).limit(full ? 1000 : 60),
      full ? supabase.from("gym_sets").select("id, workout_id, exercise_id, sort, reps, weight_lbs").order("sort").limit(20000) : Promise.resolve({ data: [], error: null }),
      // The gym bill, if Money has one (Money is owner-only; this is the same person).
      full ? supabase.from("money_recurring").select("name, amount, share, split_with, category").eq("active", true).eq("kind", "bill") : Promise.resolve({ data: [], error: null }),
    ]);
    if (n !== seq.current) return;
    if (rR.error && /gym_routines/.test(rR.error.message)) return setData({ ...EMPTY, loaded: true, ready: false });
    const bill = ((bR.data ?? []) as { name: string; amount: number; share: number | null; split_with: string | null; category: string | null }[]).find(isGymBill);
    setData({
      loaded: true,
      ready: true,
      goal: (gR.data as { weekly_goal?: number } | null)?.weekly_goal ?? 3,
      appleLast: (gR.data as { apple_last_at?: string | null } | null)?.apple_last_at ?? null,
      exercises: (eR.data ?? []) as Exercise[],
      routines: ((rR.data ?? []) as Routine[]).map((r) => ({ ...r, start_time: r.start_time ? r.start_time.slice(0, 5) : null })),
      workouts: ((wR.data ?? []) as Workout[]).map((w) => ({ ...w, distance_mi: w.distance_mi == null ? null : Number(w.distance_mi) })),
      sets: ((sR.data ?? []) as GymSet[]).map((s) => ({ ...s, weight_lbs: s.weight_lbs == null ? null : Number(s.weight_lbs) })),
      bill: bill ? { name: bill.name, amount: Number(bill.amount), share: bill.share == null ? null : Number(bill.share), split_with: bill.split_with } : null,
    });
  }, [supabase, userId, full]);

  useEffect(() => {
    const t = setTimeout(load, 50);
    return () => clearTimeout(t);
  }, [load, tasksVersion]);

  /** After routines or workouts change: make or clear today's Gym task, then refresh Today and this page. */
  const sync = useCallback(async () => {
    await supabase.rpc("gym_tasks", { p_today: today });
    await Promise.all([refresh(), load()]);
  }, [supabase, today, refresh, load]);

  const workoutMap = useMemo(() => new Map(data.workouts.map((w) => [w.id, w])), [data.workouts]);
  const exerciseMap = useMemo(() => new Map(data.exercises.map((e) => [e.id, e])), [data.exercises]);

  /** Find an exercise by name (any case), or make it. */
  const exerciseNamed = useCallback(
    async (name: string): Promise<Exercise | null> => {
      const clean = name.trim().slice(0, 60);
      if (!clean) return null;
      const have = data.exercises.find((e) => e.name.toLowerCase() === clean.toLowerCase());
      if (have) return have;
      const { data: made, error } = await supabase.from("gym_exercises").insert({ user_id: userId, name: clean }).select("id, name, kind").single();
      if (error) {
        const { data: again } = await supabase.from("gym_exercises").select("id, name, kind").ilike("name", clean).maybeSingle();
        return (again as Exercise | null) ?? null;
      }
      setData((d) => ({ ...d, exercises: [...d.exercises, made as Exercise].sort((a, b) => a.name.localeCompare(b.name)) }));
      return made as Exercise;
    },
    [supabase, userId, data.exercises],
  );

  return { ...data, workoutMap, exerciseMap, reload: load, sync, exerciseNamed, supabase, userId, today, setData };
}
export type GymApi = ReturnType<typeof useGym>;
