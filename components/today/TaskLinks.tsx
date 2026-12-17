"use client";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { supabaseBrowser } from "@/lib/supabase/client";
import { prettyDate } from "@/lib/time";
import type { Task, TaskStatus } from "@/lib/types";

type Mini = { id: string; title: string; status: TaskStatus; plan_date: string | null; parent_id: string | null };

/** Steps of a task, and which task it's part of or waits on. Changes save right away. */
export function TaskLinks({ task }: { task: Task }) {
  const { updateTask, refresh, today, userId } = useData();
  const [supabase] = useState(supabaseBrowser);
  const [open, setOpen] = useState<Mini[]>([]);
  const [steps, setSteps] = useState<Mini[]>([]);
  const [parentId, setParentId] = useState(task.parent_id ?? "");
  const [afterId, setAfterId] = useState(task.after_id ?? "");
  const [newStep, setNewStep] = useState("");
  const [n, setN] = useState(0); // reload after a change

  useEffect(() => {
    let live = true;
    const cols = "id, title, status, plan_date, parent_id";
    const linked = [task.parent_id, task.after_id].filter((x): x is string => !!x);
    Promise.all([
      supabase.from("tasks").select(cols).in("status", ["todo", "doing"]).neq("id", task.id).order("plan_date", { nullsFirst: false }).limit(300),
      supabase.from("tasks").select(cols).eq("parent_id", task.id).neq("status", "dropped").order("created_at"),
      linked.length ? supabase.from("tasks").select(cols).in("id", linked) : Promise.resolve({ data: [] }),
    ]).then(([o, s, l]) => {
      if (!live) return;
      const byId = new Map<string, Mini>();
      for (const t of [...((l.data ?? []) as Mini[]), ...((o.data ?? []) as Mini[])]) byId.set(t.id, t);
      setOpen([...byId.values()]);
      setSteps((s.data ?? []) as Mini[]);
    });
    return () => {
      live = false;
    };
  }, [supabase, task.id, task.parent_id, task.after_id, n]);

  // A task can't be part of one of its own steps.
  const below = new Set<string>([task.id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const t of [...open, ...steps])
      if (t.parent_id && below.has(t.parent_id) && !below.has(t.id)) {
        below.add(t.id);
        grew = true;
      }
  }
  const label = (t: Mini) => `${t.title}${t.plan_date ? ` · ${prettyDate(t.plan_date, today)}` : ""}${t.status === "done" ? " ✓" : ""}`;

  const link = async (patch: { parent_id?: string | null; after_id?: string | null }) => {
    await updateTask(task.id, patch);
    setN((x) => x + 1);
  };
  const addStep = async () => {
    const title = newStep.trim();
    if (!title || !userId) return;
    setNewStep("");
    await supabase.from("tasks").insert({
      user_id: userId,
      title,
      area: task.area,
      plan_date: task.plan_date ?? today,
      parent_id: task.id,
      ...(task.project_id ? { project_id: task.project_id } : {}),
      source: "step",
    });
    setN((x) => x + 1);
    await refresh();
  };
  const tick = async (s: Mini) => {
    const done = s.status !== "done";
    setSteps((list) => list.map((x) => (x.id === s.id ? { ...x, status: done ? "done" : "todo" } : x)));
    await updateTask(s.id, done ? { status: "done", completed_at: new Date().toISOString() } : { status: "todo", completed_at: null });
  };

  return (
    <div className="space-y-3 rounded-xl bg-stone-50 p-3 dark:bg-stone-950" aria-label="Linked tasks">
      <div>
        <div className="mb-1 flex items-baseline justify-between text-sm">
          <span className="font-medium">Steps</span>
          {steps.length > 0 && (
            <span className="tnum text-stone-500">
              {steps.filter((s) => s.status === "done").length}/{steps.length} done
            </span>
          )}
        </div>
        {steps.length > 0 && (
          <ul className="mb-2">
            {steps.map((s) => (
              <li key={s.id} className="flex min-h-11 items-center gap-2">
                <input type="checkbox" className="size-5" checked={s.status === "done"} onChange={() => void tick(s)} aria-label={`Step done: ${s.title}`} />
                <span className={s.status === "done" ? "text-stone-400 line-through" : ""}>{s.title}</span>
              </li>
            ))}
          </ul>
        )}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void addStep();
          }}
        >
          <input className="input" placeholder="Add a step" value={newStep} onChange={(e) => setNewStep(e.target.value)} aria-label="Add a step" />
          <button className="btn-outline" disabled={!newStep.trim()}>
            Add
          </button>
        </form>
      </div>
      <label className="block text-sm">
        <span className="mb-1 block text-stone-500">Part of</span>
        <select
          className="input"
          value={parentId}
          onChange={(e) => {
            setParentId(e.target.value);
            void link({ parent_id: e.target.value || null });
          }}
        >
          <option value="">Not part of another task</option>
          {open
            .filter((t) => !below.has(t.id))
            .map((t) => (
              <option key={t.id} value={t.id}>
                {label(t)}
              </option>
            ))}
        </select>
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-stone-500">Waiting on</span>
        <select
          className="input"
          value={afterId}
          onChange={(e) => {
            setAfterId(e.target.value);
            void link({ after_id: e.target.value || null });
          }}
        >
          <option value="">Not waiting on anything</option>
          {open.map((t) => (
            <option key={t.id} value={t.id}>
              {label(t)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
