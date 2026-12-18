"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { saveLatest } from "@/components/saveLatest";
import { useData } from "@/components/DataProvider";
import type { Habit, HabitCheck, Routine, RoutineStep } from "@/lib/habits";
import { supabaseBrowser } from "@/lib/supabase/client";
import { addDays } from "@/lib/time";

type Data = {
  loaded: boolean;
  /** false until the SQL for this has been run. */
  ready: boolean;
  habits: Habit[];
  checks: HabitCheck[];
  routines: Routine[];
  steps: RoutineStep[];
  /** Routine steps done today. */
  done: Set<string>;
};
const EMPTY: Data = { loaded: false, ready: true, habits: [], checks: [], routines: [], steps: [], done: new Set() };

/** Habits (a year of checks, for streaks) and routines with today's ticks. Live across devices. */
export function useHabits() {
  const [supabase] = useState(supabaseBrowser);
  const { userId, today } = useData();
  const [data, setData] = useState<Data>(EMPTY);
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (!userId) return;
    const n = ++seq.current;
    const [h, c, r, s, d] = await Promise.all([
      supabase.from("habits").select("*").order("sort").order("created_at"),
      supabase.from("habit_checks").select("habit_id, day, count").gte("day", addDays(today, -400)).limit(20000),
      supabase.from("routines").select("*").order("at").order("sort"),
      supabase.from("routine_steps").select("*").order("sort"),
      supabase.from("routine_checks").select("step_id").eq("day", today),
    ]);
    if (n !== seq.current) return;
    if (h.error && /habits/.test(h.error.message)) return setData({ ...EMPTY, loaded: true, ready: false });
    setData({
      loaded: true,
      ready: true,
      habits: (h.data ?? []) as Habit[],
      checks: (c.data ?? []) as HabitCheck[],
      routines: ((r.data ?? []) as Routine[]).map((x) => ({ ...x, at: x.at.slice(0, 5) })),
      steps: (s.data ?? []) as RoutineStep[],
      done: new Set(((d.data ?? []) as { step_id: string }[]).map((x) => x.step_id)),
    });
  }, [supabase, userId, today]);

  /** Just today's routine ticks. */
  const loadDone = useCallback(async () => {
    const { data: d, error } = await supabase.from("routine_checks").select("step_id").eq("day", today);
    if (!error) setData((x) => ({ ...x, done: new Set(((d ?? []) as { step_id: string }[]).map((r) => r.step_id)) }));
  }, [supabase, today]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    if (!userId) return () => clearTimeout(t);
    const ch = supabase
      .channel(`habits-${userId}`)
      // Apply the one changed check instead of reloading a year of them on every tap.
      .on("postgres_changes", { event: "*", schema: "public", table: "habit_checks", filter: `user_id=eq.${userId}` }, (p) => {
        const row = (p.eventType === "DELETE" ? p.old : p.new) as Partial<HabitCheck>;
        if (!row.habit_id || !row.day) return void load();
        setData((d) => {
          const rest = d.checks.filter((c) => !(c.habit_id === row.habit_id && c.day === row.day));
          return { ...d, checks: p.eventType === "DELETE" ? rest : [...rest, { habit_id: row.habit_id!, day: row.day!, count: row.count ?? 1 }] };
        });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "routine_checks", filter: `user_id=eq.${userId}` }, () => void loadDone())
      .subscribe();
    return () => {
      clearTimeout(t);
      void supabase.removeChannel(ch);
    };
  }, [supabase, userId, load, loadDone]);

  /** Set a habit's count for a day (0 removes the check). */
  const setCount = useCallback(
    async (habitId: string, day: string, count: number) => {
      setData((d) => ({
        ...d,
        checks: [...d.checks.filter((c) => !(c.habit_id === habitId && c.day === day)), ...(count > 0 ? [{ habit_id: habitId, day, count }] : [])],
      }));
      // quick taps (water +1 +1 +1) save in order, latest wins
      const err = await saveLatest(`habit|${habitId}|${day}`, count, async (c) => {
        const { error } =
          c > 0
            ? await supabase.from("habit_checks").upsert({ habit_id: habitId, user_id: userId, day, count: c }, { onConflict: "habit_id,day" })
            : await supabase.from("habit_checks").delete().eq("habit_id", habitId).eq("day", day);
        return error?.message ?? null;
      });
      if (err) await load();
      return err;
    },
    [supabase, userId, load],
  );

  const toggleStep = useCallback(
    async (stepId: string) => {
      const on = data.done.has(stepId);
      setData((d) => {
        const done = new Set(d.done);
        if (on) done.delete(stepId);
        else done.add(stepId);
        return { ...d, done };
      });
      const err = await saveLatest(`step|${stepId}|${today}`, !on, async (want) => {
        const { error } = want
          ? await supabase.from("routine_checks").upsert({ step_id: stepId, user_id: userId, day: today }, { onConflict: "step_id,day", ignoreDuplicates: true })
          : await supabase.from("routine_checks").delete().eq("step_id", stepId).eq("day", today);
        return error?.message ?? null;
      });
      if (err) await load();
    },
    [supabase, userId, today, data.done, load],
  );

  return { ...data, today, load, setCount, toggleStep, supabase, userId };
}
