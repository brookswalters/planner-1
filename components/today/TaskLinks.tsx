"use client";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Task } from "@/lib/types";
import { TaskPicker, type PickTask } from "./TaskPicker";

/** "- Buy paper", "2. Wrap" -> the words, one step per line. */
const stepLines = (text: string) =>
  text
    .split(/\n+/)
    .map((l) => l.replace(/^\s*(?:[-*•–·=+>]|\d{1,2}[.)]|\[ ?[xX ]?\])\s*/, "").trim())
    .filter(Boolean)
    .map((l) => l.slice(0, 200));

/** Steps of a task, the task it's part of, and the tasks it waits on. Changes save right away. */
export function TaskLinks({ task }: { task: Task }) {
  const { refresh, today, userId } = useData();
  const [supabase] = useState(supabaseBrowser);
  const [all, setAll] = useState<PickTask[]>([]);
  const [steps, setSteps] = useState<PickTask[]>([]);
  const [parentId, setParentId] = useState(task.parent_id ?? null);
  const [waits, setWaits] = useState<string[]>(task.wait_ids ?? []);
  const [newSteps, setNewSteps] = useState("");
  const [picking, setPicking] = useState<"steps" | "parent" | "waits" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [n, setN] = useState(0); // reload after a change

  useEffect(() => {
    let live = true;
    const cols = "id, title, status, plan_date, parent_id, wait_ids";
    const linked = [task.parent_id, ...(task.wait_ids ?? [])].filter((x): x is string => !!x);
    Promise.all([
      supabase.from("tasks").select(cols).in("status", ["todo", "doing"]).neq("id", task.id).order("plan_date", { nullsFirst: false }).limit(400),
      supabase.from("tasks").select(cols).eq("parent_id", task.id).neq("status", "dropped").order("created_at"),
      linked.length ? supabase.from("tasks").select(cols).in("id", linked) : Promise.resolve({ data: [] }),
    ]).then(([o, s, l]) => {
      if (!live) return;
      const byId = new Map<string, PickTask>();
      for (const t of [...((l.data ?? []) as PickTask[]), ...((o.data ?? []) as PickTask[])]) byId.set(t.id, t);
      setAll([...byId.values()]);
      setSteps((s.data ?? []) as PickTask[]);
    });
    return () => {
      live = false;
    };
  }, [supabase, task.id, task.parent_id, task.wait_ids, n]);

  const byId = new Map(all.map((t) => [t.id, t]));
  const open = all.filter((t) => t.status === "todo" || t.status === "doing");
  // A task can't be part of one of its own steps, and can't take the task it's part of as a step.
  const below = new Set<string>([task.id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const t of [...all, ...steps])
      if (t.parent_id && below.has(t.parent_id) && !below.has(t.id)) {
        below.add(t.id);
        grew = true;
      }
  }
  const above = new Set<string>();
  for (let id = parentId, hops = 0; id && hops < 50; id = byId.get(id)?.parent_id ?? null, hops++) above.add(id);

  const done = async (err: { message: string } | null) => {
    setError(err ? (/wait on each other|steps of each other/.test(err.message) ? "That would make them wait on each other in a loop." : err.message) : null);
    setPicking(null);
    setN((x) => x + 1);
    await refresh();
  };
  const addSteps = async () => {
    const titles = stepLines(newSteps);
    if (!titles.length || !userId) return;
    setNewSteps("");
    const { error } = await supabase.from("tasks").insert(
      titles.map((title) => ({
        user_id: userId,
        title,
        area: task.area,
        plan_date: task.plan_date ?? today,
        parent_id: task.id,
        ...(task.project_id ? { project_id: task.project_id } : {}),
        source: "step",
      })),
    );
    await done(error);
  };
  const attach = async (ids: string[]) => done((await supabase.from("tasks").update({ parent_id: task.id }).in("id", ids)).error);
  const detach = async (id: string) => done((await supabase.from("tasks").update({ parent_id: null }).eq("id", id)).error);
  const setParent = async (id: string | null) => {
    const { error } = await supabase.from("tasks").update({ parent_id: id }).eq("id", task.id);
    if (!error) setParentId(id);
    await done(error);
  };
  const saveWaits = async (ids: string[]) => {
    const { error } = await supabase.from("tasks").update({ wait_ids: ids }).eq("id", task.id);
    if (!error) setWaits(ids);
    await done(error);
  };
  const tick = async (s: PickTask) => {
    const finished = s.status !== "done";
    setSteps((list) => list.map((x) => (x.id === s.id ? { ...x, status: finished ? "done" : "todo" } : x)));
    await supabase
      .from("tasks")
      .update(finished ? { status: "done", completed_at: new Date().toISOString() } : { status: "todo", completed_at: null })
      .eq("id", s.id);
    await refresh();
  };

  // Typing one line that matches a task you have: offer to attach that one instead of making a copy.
  const typed = newSteps.trim().toLowerCase();
  const matches =
    typed.length >= 3 && !typed.includes("\n")
      ? open.filter((t) => !below.has(t.id) && !above.has(t.id) && t.title.toLowerCase().includes(typed)).slice(0, 3)
      : [];
  const lines = stepLines(newSteps).length;
  const chip = "flex min-h-9 max-w-full items-center gap-1 rounded-full pl-3 text-sm";

  return (
    <div className="space-y-4 rounded-xl bg-stone-50 p-3 dark:bg-stone-950" aria-label="Linked tasks">
      {error && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
      <section aria-label="Steps">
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
                <input type="checkbox" className="size-5 shrink-0" checked={s.status === "done"} onChange={() => void tick(s)} aria-label={`Step done: ${s.title}`} />
                <span className={`min-w-0 flex-1 truncate ${s.status === "done" ? "text-stone-400 line-through" : ""}`}>{s.title}</span>
                <button className="btn-ghost min-h-10 px-2 text-sm text-stone-500" onClick={() => void detach(s.id)} aria-label={`Take ${s.title} out of the steps`}>
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-start gap-2">
          <textarea
            className="input min-h-11 py-2.5"
            rows={Math.min(5, Math.max(1, newSteps.split("\n").length))}
            placeholder="Add steps, one per line"
            value={newSteps}
            onChange={(e) => setNewSteps(e.target.value)}
            onKeyDown={(e) => {
              // Enter adds on a single line; Shift+Enter (or pasting a list) makes more lines
              if (e.key === "Enter" && !e.shiftKey && !newSteps.includes("\n")) {
                e.preventDefault();
                void addSteps();
              }
            }}
            aria-label="Add steps"
          />
          <button className="btn-outline shrink-0" disabled={!lines} onClick={() => void addSteps()}>
            {lines > 1 ? `Add ${lines}` : "Add"}
          </button>
        </div>
        {matches.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-sm">
            <span className="text-stone-500">Already have it?</span>
            {matches.map((t) => (
              <button
                key={t.id}
                className="min-h-9 max-w-full truncate rounded-full bg-stone-200 px-3 dark:bg-stone-800"
                onClick={() => {
                  setNewSteps("");
                  void attach([t.id]);
                }}
              >
                ↳ Attach “{t.title}”
              </button>
            ))}
          </div>
        )}
        {picking === "steps" ? (
          <div className="mt-2">
            <TaskPicker
              label="Attach tasks as steps"
              tasks={open.filter((t) => !below.has(t.id) && !above.has(t.id) && t.parent_id !== task.id)}
              today={today}
              multiple
              action="Attach"
              onPick={(ids) => void attach(ids)}
              onCancel={() => setPicking(null)}
            />
          </div>
        ) : (
          <button className="btn-ghost mt-1 min-h-10 px-1 text-sm" onClick={() => setPicking("steps")}>
            ＋ Attach tasks you already have
          </button>
        )}
      </section>

      <section aria-label="Part of" className="text-sm">
        <div className="mb-1 text-stone-500">Part of</div>
        {picking === "parent" ? (
          <TaskPicker
            label="Make it a step of"
            tasks={open.filter((t) => !below.has(t.id))}
            today={today}
            multiple={false}
            action="Pick"
            onPick={([id]) => void setParent(id)}
            onCancel={() => setPicking(null)}
          />
        ) : parentId ? (
          <span className={`${chip} w-fit bg-stone-200 dark:bg-stone-800`}>
            <span className="truncate">↳ {byId.get(parentId)?.title ?? "Another task"}</span>
            <button className="min-h-9 px-2.5" onClick={() => void setParent(null)} aria-label="Not part of that task any more">
              ✕
            </button>
          </span>
        ) : (
          <button className="btn-ghost min-h-10 px-1 text-sm" onClick={() => setPicking("parent")}>
            ＋ Make it a step of another task
          </button>
        )}
      </section>

      <section aria-label="Waiting on" className="text-sm">
        <div className="mb-1 text-stone-500">Waiting on {waits.length > 1 ? "(all of these)" : ""}</div>
        {waits.length > 0 && (
          <div className="mb-1 flex flex-wrap gap-1.5">
            {waits.map((id) => {
              const t = byId.get(id);
              const finished = t?.status === "done" || t?.status === "dropped";
              return (
                <span key={id} className={`${chip} ${finished ? "bg-stone-200 text-stone-500 dark:bg-stone-800" : "bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-200"}`}>
                  <span className="truncate">
                    {finished ? "✓" : "⏳"} {t?.title ?? "A task"}
                  </span>
                  <button className="min-h-9 px-2.5" onClick={() => void saveWaits(waits.filter((x) => x !== id))} aria-label={`Stop waiting on ${t?.title ?? "that task"}`}>
                    ✕
                  </button>
                </span>
              );
            })}
          </div>
        )}
        {picking === "waits" ? (
          <TaskPicker
            label="Wait on"
            tasks={open.filter((t) => !waits.includes(t.id))}
            today={today}
            multiple
            action="Wait on"
            onPick={(ids) => void saveWaits([...waits, ...ids].slice(0, 20))}
            onCancel={() => setPicking(null)}
          />
        ) : (
          <button className="btn-ghost min-h-10 px-1 text-sm" onClick={() => setPicking("waits")}>
            ＋ Wait on {waits.length ? "another task" : "a task"}
          </button>
        )}
      </section>
    </div>
  );
}
