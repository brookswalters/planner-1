"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { runDailyTasks } from "./dailyTasks";
import { addDays, ctToISO, todayCT, weekDates } from "@/lib/time";
import { cleanPriorities, mondayOf, type Priority } from "@/lib/review";
import { projectKey, projectName } from "@/lib/work";
import type { CalEvent, DayPlan, DraftTask, Goal, GoalCheckin, Profile, Task } from "@/lib/types";

type WeekDone = Pick<Task, "id" | "area" | "completed_at">;
type PlannedDay = Pick<DayPlan, "plan_date" | "top3" | "shutdown_done">;

type Snapshot = {
  today: string;
  tasks: Task[]; // plan_date = today
  dayPlan: DayPlan | null;
  events: CalEvent[];
  weekDone: WeekDone[];
  plannedDays: PlannedDay[];
  slipping: Task[];
  priorities: Priority[]; // this week's 3, from the weekly review
};

type DataCtx = Snapshot & {
  ready: boolean;
  /** Changes only when today's tasks really change (not when the same list is loaded again): reload on this, not on `tasks`. */
  tasksVersion: string;
  userId: string | null;
  profile: Profile | null;
  saveProfile: (patch: Partial<Omit<Profile, "user_id">>) => Promise<string | null>;
  goals: Goal[];
  checkins: GoalCheckin[];
  someday: Task[];
  refresh: () => Promise<void>;
  addTasks: (drafts: DraftTask[], extra?: { source?: string; pencil_page_id?: string | null }) => Promise<string | null>;
  updateTask: (id: string, patch: Partial<Task>) => Promise<void>;
  setDone: (id: string, done: boolean) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
  pushToTomorrow: (id: string) => Promise<void>;
  moveToSomeday: (id: string) => Promise<void>;
  bringToToday: (id: string) => Promise<void>;
  setTop3: (ids: string[]) => Promise<void>;
  saveDayPlan: (patch: Partial<Pick<DayPlan, "morning_note" | "shutdown_done" | "shutdown_note">>) => Promise<void>;
  checkin: (goalId: string, kept: boolean, note?: string | null) => Promise<void>;
  saveGoal: (goal: Partial<Goal> & { name: string; started_on: string }) => Promise<string | null>;
  togglePriority: (index: number) => Promise<void>;
};

const Ctx = createContext<DataCtx | null>(null);

export function useData() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useData outside DataProvider");
  return v;
}

const CACHE_KEY = "lifehub:snapshot:v1";
const PROFILE_COLS =
  "user_id, display_name, home, parse_hints, digest_time, reminders_on, quiet_start, quiet_end, daily_cap, weekly_day, weekly_time, weather_lat, weather_lon, weather_place, task_remind_min, shutdown_time, meeting_remind_min, meeting_remind_scope";
export const PROFILE_KEY = "lifehub:profile:v1";
const empty = (today: string): Snapshot => ({
  today,
  tasks: [],
  dayPlan: null,
  events: [],
  weekDone: [],
  plannedDays: [],
  slipping: [],
  priorities: [],
});

export function DataProvider({ children }: { children: ReactNode }) {
  const supabase = supabaseBrowser();
  const [userId, setUserId] = useState<string | null>(null);
  const [snap, setSnap] = useState<Snapshot>(() => empty(todayCT()));
  const [goals, setGoals] = useState<Goal[]>([]);
  const [checkins, setCheckins] = useState<GoalCheckin[]>([]);
  const [someday, setSomeday] = useState<Task[]>([]);
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const loadSeq = useRef(0);
  const snapRef = useRef(snap);
  useEffect(() => {
    snapRef.current = snap;
  }, [snap]);

  // ---- load ---------------------------------------------------------------
  const load = useCallback(
    async (uid: string) => {
      const seq = ++loadSeq.current;
      const today = todayCT();

      // The day's automatic tasks (bills, birthdays, pet doses, upkeep, ...), once a day, one run at a time.
      await runDailyTasks(supabase, uid, today);

      const week = weekDates(today);
      const [profileR, tasksR, planR, eventsR, doneR, plannedR, slipR, goalsR, checkR, somedayR, weekPlanR] = await Promise.all([
        // Newer columns may not exist until their SQL update runs: fall back to the basics.
        supabase
          .from("profiles")
          .select(PROFILE_COLS)
          .maybeSingle()
          .then((r) =>
            r.error ? supabase.from("profiles").select("user_id, display_name, home, parse_hints, digest_time").maybeSingle() : r,
          ),
        supabase.from("tasks").select("*").eq("plan_date", today).neq("status", "dropped").order("created_at"),
        supabase.from("day_plans").select("*").eq("plan_date", today).maybeSingle(),
        supabase
          .from("events_cache")
          .select("id, calendar, title, start_at, end_at, all_day")
          .gte("start_at", ctToISO(today, 0))
          .lt("start_at", ctToISO(addDays(today, 1), 0))
          .order("start_at"),
        supabase.from("tasks").select("id, area, completed_at").eq("status", "done").gte("completed_at", ctToISO(week[0], 0)),
        supabase
          .from("day_plans")
          .select("plan_date, top3, shutdown_done")
          .gte("plan_date", addDays(today, -120))
          .order("plan_date", { ascending: false }),
        supabase
          .from("tasks")
          .select("*")
          .in("status", ["todo", "doing"])
          .not("plan_date", "is", null)
          .gte("rollover_count", 1)
          .order("rollover_count", { ascending: false })
          .limit(3),
        supabase.from("goals").select("*").eq("archived", false).order("started_on"),
        supabase.from("goal_checkins").select("*").order("day"),
        supabase.from("tasks").select("*").is("plan_date", null).in("status", ["todo", "doing"]).order("created_at"),
        supabase.from("week_plans").select("priorities").eq("week_start", mondayOf(today)).maybeSingle(),
      ]);
      if (seq !== loadSeq.current) return; // a newer load is in flight

      const next: Snapshot = {
        today,
        tasks: (tasksR.data as Task[]) ?? [],
        dayPlan: (planR.data as DayPlan) ?? null,
        events: (eventsR.data as CalEvent[]) ?? [],
        weekDone: (doneR.data as WeekDone[]) ?? [],
        plannedDays: (plannedR.data as PlannedDay[]) ?? [],
        slipping: (slipR.data as Task[]) ?? [],
        priorities: cleanPriorities(weekPlanR.data?.priorities),
      };
      if (tasksR.error) {
        console.warn("load failed", tasksR.error);
        return;
      }
      setSnap(next);
      if (profileR.data) {
        setProfile(profileR.data as Profile);
        try {
          localStorage.setItem(PROFILE_KEY, JSON.stringify(profileR.data));
        } catch {}
      }
      setGoals((goalsR.data as Goal[]) ?? []);
      setCheckins((checkR.data as GoalCheckin[]) ?? []);
      setSomeday((somedayR.data as Task[]) ?? []);
      setReady(true);
      // Goals stay out of the cache on purpose.
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({ uid, snap: next }));
      } catch {}
    },
    [supabase],
  );

  // ---- boot: paint from cache, then auth + network ------------------------
  useEffect(() => {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        const cached = JSON.parse(raw) as { uid: string; snap: Snapshot };
        if (cached.snap.today === todayCT()) {
          // Paint from the last snapshot before the network answers (client-only storage).
          // eslint-disable-next-line react-hooks/set-state-in-effect
          setSnap({ ...empty(cached.snap.today), ...cached.snap });
          const p = localStorage.getItem(PROFILE_KEY);
          if (p) setProfile(JSON.parse(p) as Profile);
          setReady(true);
        }
      }
    } catch {}

    let cancelled = false;
    supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      const uid = data.session?.user.id ?? null;
      setUserId(uid);
      if (uid) load(uid);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      setUserId(session?.user.id ?? null);
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, [supabase, load]);

  // ---- realtime + day change + focus refresh ------------------------------
  useEffect(() => {
    if (!userId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => load(userId), 150);
    };
    const filter = `user_id=eq.${userId}`;
    const channel = supabase
      .channel(`lifehub-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "tasks", filter }, soon)
      .on("postgres_changes", { event: "*", schema: "public", table: "day_plans", filter }, soon)
      .on("postgres_changes", { event: "*", schema: "public", table: "goal_checkins", filter }, soon)
      .on("postgres_changes", { event: "*", schema: "public", table: "events_cache", filter }, soon)
      .on("postgres_changes", { event: "*", schema: "public", table: "week_plans", filter }, soon)
      .subscribe();

    // Calendars: ask the server to re-pull them on open / return (it skips ones fresher than 5 min).
    let lastCal = 0;
    const refreshCalendars = () => {
      if (Date.now() - lastCal < 5 * 60_000) return;
      lastCal = Date.now();
      fetch("/api/calendar/refresh", { method: "POST" }).catch(() => {});
    };
    refreshCalendars();

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        soon();
        refreshCalendars();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", soon);
    // Left open on the iPad all day: notice midnight in Chicago.
    const tick = setInterval(() => {
      if (todayCT() !== snapRef.current.today) soon();
    }, 30_000);

    return () => {
      clearTimeout(timer);
      clearInterval(tick);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", soon);
      supabase.removeChannel(channel);
    };
  }, [supabase, userId, load]);

  const refresh = useCallback(async () => {
    if (userId) await load(userId);
  }, [userId, load]);

  // ---- mutations (optimistic, then write; realtime reconciles) ------------
  const patchLocal = useCallback((id: string, patch: Partial<Task>) => {
    setSnap((s) => {
      const tasks = s.tasks
        .map((t) => (t.id === id ? { ...t, ...patch } : t))
        .filter((t) => t.plan_date === s.today && t.status !== "dropped");
      return { ...s, tasks };
    });
    setSomeday((list) => list.map((t) => (t.id === id ? { ...t, ...patch } : t)).filter((t) => t.plan_date === null));
  }, []);

  const updateTask = useCallback(
    async (id: string, patch: Partial<Task>) => {
      patchLocal(id, patch);
      const { error } = await supabase.from("tasks").update(patch).eq("id", id);
      if (error) {
        console.warn(error);
        await refresh();
      }
    },
    [supabase, patchLocal, refresh],
  );

  const setDone = useCallback(
    async (id: string, done: boolean) => {
      await updateTask(id, done ? { status: "done", completed_at: new Date().toISOString() } : { status: "todo", completed_at: null });
      // A finished "Pay ..." task offers to log the payment (MoneyPaidToast listens).
      const t = snapRef.current.tasks.find((x) => x.id === id) ?? snapRef.current.slipping.find((x) => x.id === id);
      if (done && t?.money_entry_id) window.dispatchEvent(new CustomEvent("lifehub:bill-paid", { detail: { entryId: t.money_entry_id } }));
      // A "Ship ..." task ticks Shipped in Card Vault (the Cards tile refreshes when it hears back).
      if (t?.card_ref)
        void fetch("/api/cards/ship", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ref: t.card_ref, shipped: done }),
        })
          .then(() => window.dispatchEvent(new Event("lifehub:cards-changed")))
          .catch(() => {}); // the next sync re-sends it
    },
    [updateTask],
  );

  const findTask = (id: string) => snapRef.current.tasks.find((t) => t.id === id) ?? snapRef.current.slipping.find((t) => t.id === id);

  const pushToTomorrow = useCallback(
    (id: string) => {
      const t = findTask(id);
      return updateTask(id, {
        plan_date: addDays(todayCT(), 1),
        start_at: null,
        rollover_count: (t?.rollover_count ?? 0) + 1,
      });
    },
    [updateTask],
  );

  const moveToSomeday = useCallback((id: string) => updateTask(id, { plan_date: null, start_at: null }), [updateTask]);
  const bringToToday = useCallback(
    async (id: string) => {
      await updateTask(id, { plan_date: todayCT(), status: "todo" });
      await refresh();
    },
    [updateTask, refresh],
  );

  const deleteTask = useCallback(
    async (id: string) => {
      setSnap((s) => ({ ...s, tasks: s.tasks.filter((t) => t.id !== id) }));
      setSomeday((l) => l.filter((t) => t.id !== id));
      // A Card Vault "Ship …" task is dropped, not deleted, so the Cards sync remembers it was dismissed
      // and doesn't make it again. Card Vault itself isn't changed.
      const { data: dropped } = await supabase.from("tasks").update({ status: "dropped" }).eq("id", id).not("card_ref", "is", null).select("id");
      if (!dropped?.length) await supabase.from("tasks").delete().eq("id", id);
    },
    [supabase],
  );

  const addTasks = useCallback(
    async (drafts: DraftTask[], extra?: { source?: string; pencil_page_id?: string | null }) => {
      if (!drafts.length) return null;
      // Work projects by name: an existing one ("RTC" matches "RTC Project"), or a new one made here.
      const want = [...new Set(drafts.filter((d) => d.area === "work" && d.project?.trim()).map((d) => projectName(d.project!)))];
      const ids = new Map<string, string>();
      if (want.length) {
        const { data: have } = await supabase.from("ba_projects").select("id, name");
        for (const p of have ?? []) ids.set(projectKey(p.name), p.id);
        const add = want.filter((n) => !ids.has(projectKey(n)));
        if (add.length) {
          const { data: made, error } = await supabase.from("ba_projects").insert(add.map((name) => ({ name: name.slice(0, 120) }))).select("id, name");
          if (error) return error.message;
          for (const p of made ?? []) ids.set(projectKey(p.name), p.id);
        }
      }
      // Steps and "waiting on" links inside the tray: give linked drafts their ids up front, so one
      // insert saves them all (a step always comes after its task in the list).
      const refIds = new Map<string, string>();
      for (const d of drafts) if (d.ref && drafts.some((o) => o.parent_ref === d.ref || o.after_ref === d.ref)) refIds.set(d.ref, crypto.randomUUID());
      const rows = drafts.map(({ project, ref, parent_ref, after_ref, parent_id: existingParent, ...rest }) => {
        const d = { ...rest };
        delete d.parent_title; // only for the tray's chip
        const project_id = d.area === "work" && project ? ids.get(projectKey(project)) : undefined;
        const id = ref ? refIds.get(ref) : undefined;
        const parent_id = (parent_ref ? refIds.get(parent_ref) : undefined) ?? existingParent ?? undefined;
        const after_id = after_ref ? refIds.get(after_ref) : undefined;
        return {
          ...d,
          ...(id ? { id } : {}),
          ...(project_id ? { project_id } : {}),
          ...(parent_id ? { parent_id } : {}),
          ...(after_id ? { wait_ids: [after_id] } : {}),
          source: "dump",
          ...extra,
        };
      });
      const { data, error } = await supabase.from("tasks").insert(rows, { defaultToNull: false }).select("*");
      if (error) return error.message;
      const today = snapRef.current.today;
      setSnap((s) => ({ ...s, tasks: [...s.tasks, ...((data as Task[]) ?? []).filter((t) => t.plan_date === today)] }));
      return null;
    },
    [supabase],
  );

  const upsertPlan = useCallback(
    async (patch: Partial<DayPlan>) => {
      if (!userId) return;
      const today = snapRef.current.today;
      setSnap((s) => ({
        ...s,
        dayPlan: {
          ...(s.dayPlan ?? {
            id: "local",
            user_id: userId,
            plan_date: today,
            top3: [],
            morning_note: null,
            shutdown_done: false,
            shutdown_note: null,
          }),
          ...patch,
        },
      }));
      const { error } = await supabase
        .from("day_plans")
        .upsert({ user_id: userId, plan_date: today, ...patch }, { onConflict: "user_id,plan_date" });
      if (error) console.warn(error);
    },
    [supabase, userId],
  );

  const setTop3 = useCallback((ids: string[]) => upsertPlan({ top3: ids.slice(0, 3) }), [upsertPlan]);
  const saveDayPlan = useCallback((patch: Partial<DayPlan>) => upsertPlan(patch), [upsertPlan]);

  const checkin = useCallback(
    async (goalId: string, kept: boolean, note: string | null = null) => {
      if (!userId) return;
      const day = todayCT();
      setCheckins((list) => [
        ...list.filter((c) => !(c.goal_id === goalId && c.day === day)),
        { goal_id: goalId, user_id: userId, day, kept, note },
      ]);
      const { error } = await supabase
        .from("goal_checkins")
        .upsert({ goal_id: goalId, user_id: userId, day, kept, note }, { onConflict: "goal_id,day" });
      if (error) console.warn(error);
    },
    [supabase, userId],
  );

  const saveGoal = useCallback(
    async (goal: Partial<Goal> & { name: string; started_on: string }) => {
      const { id, user_id: _u, ...fields } = goal;
      void _u;
      const q = id
        ? supabase.from("goals").update(fields).eq("id", id).select("*").single()
        : supabase.from("goals").insert(fields).select("*").single();
      const { data, error } = await q;
      if (error) return error.message;
      setGoals((list) => {
        const g = data as Goal;
        const rest = list.filter((x) => x.id !== g.id);
        return g.archived ? rest : [...rest, g].sort((a, b) => a.started_on.localeCompare(b.started_on));
      });
      return null;
    },
    [supabase],
  );

  const saveProfile = useCallback(
    async (patch: Partial<Omit<Profile, "user_id">>) => {
      if (!userId) return "Not signed in";
      setProfile((p) => (p ? { ...p, ...patch } : p));
      const { data, error } = await supabase
        .from("profiles")
        .upsert({ user_id: userId, ...patch }, { onConflict: "user_id" })
        .select(PROFILE_COLS)
        .single();
      if (error) return error.message;
      setProfile(data as Profile);
      try {
        localStorage.setItem(PROFILE_KEY, JSON.stringify(data));
      } catch {}
      return null;
    },
    [supabase, userId],
  );

  const togglePriority = useCallback(
    async (index: number) => {
      if (!userId) return;
      const list = snapRef.current.priorities.map((p, i) => (i === index ? { ...p, done: !p.done } : p));
      setSnap((s) => ({ ...s, priorities: list }));
      const { error } = await supabase
        .from("week_plans")
        .upsert({ user_id: userId, week_start: mondayOf(snapRef.current.today), priorities: list }, { onConflict: "user_id,week_start" });
      if (error) console.warn(error);
    },
    [supabase, userId],
  );

  // Home Screen icon badge: what's still open on today's planner (installed app, iOS 16.4+).
  useEffect(() => {
    const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    if (!ready || !nav.setAppBadge) return;
    const n = snap.tasks.filter((t) => t.plan_date === snap.today && (t.status === "todo" || t.status === "doing")).length;
    (n ? nav.setAppBadge(n) : nav.clearAppBadge?.())?.catch(() => {});
  }, [ready, snap.tasks, snap.today]);

  const tasksVersion = useMemo(
    () => snap.tasks.map((t) => `${t.id}:${t.status}:${t.plan_date ?? ""}:${t.updated_at ?? ""}`).join("|"),
    [snap.tasks],
  );

  const value = useMemo<DataCtx>(
    () => ({
      ...snap,
      ready,
      tasksVersion,
      userId,
      profile,
      saveProfile,
      goals,
      checkins,
      someday,
      refresh,
      addTasks,
      updateTask,
      setDone,
      deleteTask,
      pushToTomorrow,
      moveToSomeday,
      bringToToday,
      setTop3,
      saveDayPlan,
      checkin,
      saveGoal,
      togglePriority,
    }),
    [
      snap,
      ready,
      tasksVersion,
      userId,
      profile,
      saveProfile,
      goals,
      checkins,
      someday,
      refresh,
      addTasks,
      updateTask,
      setDone,
      deleteTask,
      pushToTomorrow,
      moveToSomeday,
      bringToToday,
      setTop3,
      saveDayPlan,
      checkin,
      saveGoal,
      togglePriority,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
