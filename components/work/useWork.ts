"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useData } from "@/components/DataProvider";
import { supabaseBrowser } from "@/lib/supabase/client";
import { addDays, ctToISO } from "@/lib/time";
import {
  defaultStatus,
  questionTaskTitle,
  type BaItem,
  type BaProject,
  type Incident,
  type ResumeBullet,
  type Skill,
  type SkillStep,
  type Win,
  type WorkSettings,
} from "@/lib/work";

export type DoneTask = { id: string; title: string; completed_at: string };
export type QTask = { id: string; ba_item_id: string; status: string; plan_date: string | null };

/** Everything on the Work page. Owner-only tables; nothing here is shared or sent anywhere. */
export function useWork() {
  const [supabase] = useState(supabaseBrowser);
  const { userId, today, refresh } = useData();
  const [loaded, setLoaded] = useState(false);
  const [settings, setSettings] = useState<WorkSettings | null>(null);
  const [wins, setWins] = useState<Win[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [projects, setProjects] = useState<BaProject[]>([]);
  const [items, setItems] = useState<BaItem[]>([]);
  const [qTasks, setQTasks] = useState<QTask[]>([]);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [steps, setSteps] = useState<SkillStep[]>([]);
  const [bullets, setBullets] = useState<ResumeBullet[]>([]);
  const [doneWork, setDoneWork] = useState<DoneTask[]>([]);
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (!userId) return;
    const n = ++seq.current;
    const [sR, wR, iR, pR, bR, tR, kR, stR, rbR, dR] = await Promise.all([
      supabase.from("work_settings").select("*").maybeSingle(),
      supabase
        .from("work_wins")
        .select("id, day, text, tags, created_at")
        .order("day", { ascending: false })
        .order("created_at", { ascending: false }),
      supabase
        .from("oncall_incidents")
        .select("id, happened_on, system, system_other, symptom, root_cause, fix, minutes")
        .order("happened_on", { ascending: false })
        .order("created_at", { ascending: false }),
      supabase.from("ba_projects").select("*").order("created_at"),
      supabase.from("ba_items").select("*").order("sort").order("created_at"),
      supabase.from("tasks").select("id, ba_item_id, status, plan_date").not("ba_item_id", "is", null).neq("status", "dropped"),
      supabase.from("skills").select("*").order("sort").order("created_at"),
      supabase.from("skill_steps").select("id, skill_id, title, done_on, sort").order("sort").order("created_at"),
      supabase.from("resume_bullets").select("id, text, win_ids, created_at").order("created_at", { ascending: false }),
      supabase
        .from("tasks")
        .select("id, title, completed_at")
        .eq("area", "work")
        .eq("status", "done")
        .is("skill_id", null) // Learning steps aren't wins
        .gte("completed_at", ctToISO(addDays(today, -7), 0))
        .order("completed_at", { ascending: false })
        .limit(50),
    ]);
    if (n !== seq.current) return;
    setSettings((sR.data as WorkSettings | null) ?? null);
    setWins((wR.data ?? []) as Win[]);
    setDoneWork((dR.data ?? []) as DoneTask[]);
    setIncidents((iR.data ?? []) as Incident[]);
    setProjects((pR.data ?? []) as BaProject[]);
    setItems((bR.data ?? []) as BaItem[]);
    setQTasks((tR.data ?? []) as QTask[]);
    setSkills((kR.data ?? []) as Skill[]);
    setSteps((stR.data ?? []) as SkillStep[]);
    setBullets((rbR.data ?? []) as ResumeBullet[]);
    setLoaded(true);
  }, [supabase, userId, today]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const done = useCallback(
    async (error: { message: string } | null) => {
      await load();
      return error?.message ?? null;
    },
    [load],
  );

  const saveSettings = useCallback(
    async (patch: Partial<Omit<WorkSettings, "user_id">>) => {
      const { error } = await supabase
        .from("work_settings")
        .upsert({ ...patch, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
      return done(error);
    },
    [supabase, done],
  );

  const saveWin = useCallback(
    async (w: Partial<Win> & { text: string; day: string }) => {
      const row = { day: w.day, text: w.text.trim(), tags: w.tags ?? [] };
      const { error } = w.id ? await supabase.from("work_wins").update(row).eq("id", w.id) : await supabase.from("work_wins").insert(row);
      return done(error);
    },
    [supabase, done],
  );
  const deleteWin = useCallback(
    async (id: string) => done((await supabase.from("work_wins").delete().eq("id", id)).error),
    [supabase, done],
  );

  const saveIncident = useCallback(
    async (i: Partial<Incident> & { symptom: string; happened_on: string }) => {
      const row = {
        happened_on: i.happened_on,
        system: i.system ?? "other",
        system_other: i.system === "other" ? i.system_other?.trim() || null : null,
        symptom: i.symptom.trim(),
        root_cause: i.root_cause?.trim() || null,
        fix: i.fix?.trim() || null,
        minutes: i.minutes || null,
      };
      const { error } = i.id
        ? await supabase.from("oncall_incidents").update(row).eq("id", i.id)
        : await supabase.from("oncall_incidents").insert(row);
      return done(error);
    },
    [supabase, done],
  );
  const deleteIncident = useCallback(
    async (id: string) => done((await supabase.from("oncall_incidents").delete().eq("id", id)).error),
    [supabase, done],
  );

  const saveProject = useCallback(
    async (p: Partial<BaProject> & { name: string }) => {
      const row = { name: p.name.trim(), notes_url: p.notes_url?.trim() || null, active: p.active ?? true };
      const { error } = p.id
        ? await supabase.from("ba_projects").update(row).eq("id", p.id)
        : await supabase.from("ba_projects").insert(row);
      return done(error);
    },
    [supabase, done],
  );
  const deleteProject = useCallback(
    async (id: string) => done((await supabase.from("ba_projects").delete().eq("id", id)).error),
    [supabase, done],
  );

  const saveItem = useCallback(
    async (it: Partial<BaItem> & { project_id: string; kind: BaItem["kind"]; title: string }) => {
      const row = {
        project_id: it.project_id,
        kind: it.kind,
        title: it.title.trim(),
        details: it.details?.trim() || null,
        who: it.who?.trim() || null,
        on_date: it.on_date || null,
        status: it.status ?? defaultStatus(it.kind),
        ...(it.id ? {} : { sort: items.filter((x) => x.project_id === it.project_id && x.kind === it.kind).length }),
      };
      const { error } = it.id ? await supabase.from("ba_items").update(row).eq("id", it.id) : await supabase.from("ba_items").insert(row);
      return done(error);
    },
    [supabase, done, items],
  );
  const deleteItem = useCallback(
    async (id: string) => done((await supabase.from("ba_items").delete().eq("id", id)).error),
    [supabase, done],
  );

  /** An open question becomes a Work task on today's list. */
  const questionToTask = useCallback(
    async (q: BaItem) => {
      const { error } = await supabase.from("tasks").insert({
        title: questionTaskTitle(q),
        area: "work",
        plan_date: today,
        priority: 2,
        duration_min: 15,
        source: "work",
        ba_item_id: q.id,
      });
      if (!error) await refresh();
      return done(error);
    },
    [supabase, done, today, refresh],
  );

  const saveSkill = useCallback(
    async (s: Partial<Skill> & { name: string }) => {
      const row = {
        name: s.name.trim(),
        why: s.why?.trim() || null,
        weekday: s.weekday ?? 5,
        minutes: s.minutes ?? 30,
        status: s.status ?? "active",
        ...(s.id ? {} : { sort: skills.length }),
      };
      const { data, error } = s.id
        ? await supabase.from("skills").update(row).eq("id", s.id).select("id").single()
        : await supabase.from("skills").insert(row).select("id").single();
      await load();
      return { id: (data?.id as string | undefined) ?? null, error: error?.message ?? null };
    },
    [supabase, load, skills.length],
  );
  const deleteSkill = useCallback(
    async (id: string) => {
      const err = await done((await supabase.from("skills").delete().eq("id", id)).error);
      await refresh();
      return err;
    },
    [supabase, done, refresh],
  );
  const addStep = useCallback(
    async (skillId: string, title: string) => {
      const sort = steps.filter((s) => s.skill_id === skillId).length;
      return done((await supabase.from("skill_steps").insert({ skill_id: skillId, title: title.trim(), sort })).error);
    },
    [supabase, done, steps],
  );
  const toggleStep = useCallback(
    async (st: SkillStep) =>
      done(
        (
          await supabase
            .from("skill_steps")
            .update({ done_on: st.done_on ? null : today })
            .eq("id", st.id)
        ).error,
      ),
    [supabase, done, today],
  );
  const deleteStep = useCallback(
    async (id: string) => done((await supabase.from("skill_steps").delete().eq("id", id)).error),
    [supabase, done],
  );
  /** Today's weekly learning tasks right away (after adding a skill for today's weekday). */
  const runLearning = useCallback(async () => {
    await supabase.rpc("learning_tasks", { p_today: today });
    await refresh();
  }, [supabase, today, refresh]);

  const writeBullets = useCallback(
    async (winIds: string[], role: string) => {
      const res = await fetch("/api/work/resume", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ win_ids: winIds, role: role.trim() || undefined }),
      });
      const json = await res.json().catch(() => ({}));
      await load();
      return res.ok
        ? { bullets: (json.bullets ?? []) as ResumeBullet[], error: null }
        : { bullets: [], error: (json.error as string) ?? `Failed (${res.status})` };
    },
    [load],
  );
  const deleteBullet = useCallback(
    async (id: string) => done((await supabase.from("resume_bullets").delete().eq("id", id)).error),
    [supabase, done],
  );

  return {
    loaded,
    today,
    userId,
    settings,
    wins,
    doneWork,
    incidents,
    projects,
    items,
    qTasks,
    skills,
    steps,
    bullets,
    saveSettings,
    saveWin,
    deleteWin,
    saveIncident,
    deleteIncident,
    saveProject,
    deleteProject,
    saveItem,
    deleteItem,
    questionToTask,
    saveSkill,
    deleteSkill,
    addStep,
    toggleStep,
    deleteStep,
    runLearning,
    writeBullets,
    deleteBullet,
    reload: load,
  };
}
export type WorkApi = ReturnType<typeof useWork>;
