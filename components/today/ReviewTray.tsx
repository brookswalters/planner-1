"use client";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { DueChip } from "@/components/DueChip";
import { TaskPicker, type PickTask } from "./TaskPicker";
import { IconX } from "@/components/icons";
import { AREA_META } from "@/lib/areas";
import { aislesFor } from "@/lib/grocery-aisles";
import { groceryItems } from "@/lib/grocery-dump";
import { mondayOf, normName, parseIngredientLine } from "@/lib/meals";
import { KIND_META, MEMORY_KINDS, type MemoryDraft } from "@/lib/memories";
import { supabaseBrowser } from "@/lib/supabase/client";
import { addDays, formatTimeOf, fromTimeInput, prettyDate, toTimeInput } from "@/lib/time";
import { AREAS, type DraftTask } from "@/lib/types";
import { projectKey, projectName } from "@/lib/work";

/** Review what Claude read (from the brain dump or a Pencil page) before anything is saved. */
export function ReviewTray({
  tasks,
  memories: initialMemories,
  origin,
  quick,
  asking,
  onAskClaude,
  groceries: initialGroceries = [],
  groceryTask = false,
  erase = [],
  onCancel,
  onSaved,
}: {
  tasks: DraftTask[];
  memories: MemoryDraft[];
  /** Lines from a grocery list in the dump: they go to this week's grocery list. */
  groceries?: string[];
  /** Also suggest a "Get groceries" task (no open one yet). */
  groceryTask?: boolean;
  /** Board lines for tasks already finished (whiteboard photos): safe to erase. */
  erase?: string[];
  origin?: { source: string; pencil_page_id: string | null };
  /** Split up in the app (a plain list), not by Claude. */
  quick?: boolean;
  asking?: boolean;
  onAskClaude?: () => void;
  onCancel: () => void;
  onSaved: (counts: { tasks: number; memories: number }) => void;
}) {
  const { addTasks, today, userId } = useData();
  const [drafts, setDrafts] = useState<DraftTask[]>(() =>
    groceryTask && initialGroceries.length
      ? [
          ...tasks,
          groceryDraft(today),
        ]
      : tasks,
  );
  const [groceries, setGroceries] = useState(initialGroceries);
  // removed the "Get groceries" suggestion: don't bring it back
  const [noGroceryTask, setNoGroceryTask] = useState(false);
  /** "Need ketchup" was a grocery, not a task. */
  const toGroceries = (i: number) => {
    const d = drafts[i];
    const items = groceryItems(d.title);
    if (!items.length) return;
    setGroceries((g) => [...g, ...items.filter((x) => !g.some((y) => y.toLowerCase() === x.toLowerCase()))]);
    const rest = drafts
      .filter((_, j) => j !== i)
      .map((o) => ({
        ...o,
        parent_ref: d.ref && o.parent_ref === d.ref ? null : o.parent_ref,
        after_ref: d.ref && o.after_ref === d.ref ? null : o.after_ref,
      }));
    const suggest = groceryTask && !noGroceryTask && !rest.some((o) => o.ref === GROCERY_REF);
    setDrafts(suggest ? [...rest, groceryDraft(today)] : rest);
  };
  const [memories, setMemories] = useState(initialMemories);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [projects, setProjects] = useState<string[]>([]);
  const hasWork = drafts.some((d) => d.area === "work");
  useEffect(() => {
    if (!hasWork) return;
    let live = true;
    supabaseBrowser()
      .from("ba_projects")
      .select("name")
      .eq("active", true)
      .order("created_at")
      .then(({ data }) => live && setProjects((data ?? []).map((p) => p.name as string)));
    return () => {
      live = false;
    };
  }, [hasWork]);

  const total = drafts.length + memories.length + groceries.length;
  const addAll = async () => {
    if (!total) return;
    setSaving(true);
    let err: string | null = null;
    if (groceries.length) {
      // this week's list, skipping what's already on it
      const supabase = supabaseBrowser();
      const week = mondayOf(today);
      const { data: have } = await supabase.from("grocery_items").select("name").eq("week_of", week);
      const onList = new Set((have ?? []).map((g) => normName(g.name as string)));
      const parsed = groceries.map(parseIngredientLine).filter((g) => g.name && !onList.has(normName(g.name)));
      const saved = await aislesFor(supabase, parsed.map((g) => g.name)).catch(() => new Map<string, string>());
      const rows = parsed.map((g) => ({ name: g.name.slice(0, 200), qty: g.qty || null, aisle: saved.get(g.name) ?? g.aisle, auto: false, week_of: week }));
      if (rows.length) {
        const { error } = await supabase.from("grocery_items").insert(rows);
        if (error) err = `The groceries didn't save: ${error.message}`;
      }
    }
    // the "Get groceries" task lists what's on the list from this dump
    const list = drafts.map((d) => (d.ref === GROCERY_REF ? { ...d, notes: groceries.length ? `Grocery list: ${groceries.join(", ")}` : null } : d));
    if (!err && list.length) err = await addTasks(list, origin);
    if (!err && memories.length) {
      const { error } = await supabaseBrowser()
        .from("memories")
        .insert(memories.map((m) => ({ ...m, user_id: userId })));
      err = error ? `Tasks added, but the memories didn't save: ${error.message}` : null;
    }
    setSaving(false);
    if (err) {
      setError(err);
      return;
    }
    onSaved({ tasks: drafts.length, memories: memories.length });
  };
  const patchMemory = (i: number, p: Partial<MemoryDraft>) => setMemories((list) => list.map((m, j) => (j === i ? { ...m, ...p } : m)));

  const patch = (i: number, p: Partial<DraftTask>) => setDrafts((d) => d.map((t, j) => (j === i ? { ...t, ...p } : t)));

  return (
    <div
      className="mt-3 rounded-2xl border border-stone-200 bg-stone-50 p-3 dark:border-stone-700 dark:bg-stone-950"
      aria-label="Review tray"
    >
      <div className="mb-2 flex items-center justify-between">
        <h3 className="font-semibold">
          Review{" "}
          {[
            drafts.length ? `${drafts.length} task${drafts.length === 1 ? "" : "s"}` : "",
            memories.length ? `${memories.length} memor${memories.length === 1 ? "y" : "ies"}` : "",
            groceries.length ? `${groceries.length} grocer${groceries.length === 1 ? "y" : "ies"}` : "",
          ]
            .filter(Boolean)
            .join(" · ")}
        </h3>
        <span className="text-xs text-stone-500">Tap a chip to change it</span>
      </div>
      {quick && onAskClaude && (
        <p className="mb-2 flex flex-wrap items-center gap-x-2 text-sm text-stone-500">
          Split up in the app, no Claude used.
          <button className="min-h-9 font-medium text-stone-700 underline underline-offset-2 dark:text-stone-200" onClick={onAskClaude} disabled={asking}>
            {asking ? "Asking Claude…" : "Ask Claude instead"}
          </button>
        </p>
      )}
      <ul className="space-y-2">
        {drafts.map((d, i) => (
          <DraftRow
            key={i}
            draft={d}
            today={today}
            projects={projects}
            step={!!d.parent_ref && drafts.some((o) => o.ref === d.parent_ref)}
            after={d.after_ref ? (drafts.find((o) => o.ref === d.after_ref)?.title ?? null) : null}
            onChange={(p) => patch(i, p)}
            onGroceries={d.area === "work" || d.ref === GROCERY_REF ? undefined : () => toGroceries(i)}
            onRemove={() => {
              if (d.ref === GROCERY_REF) setNoGroceryTask(true);
              // a removed task's steps stand on their own, and nothing waits on it any more
              setDrafts(
                drafts
                  .filter((_, j) => j !== i)
                  .map((o) => ({
                    ...o,
                    parent_ref: d.ref && o.parent_ref === d.ref ? null : o.parent_ref,
                    after_ref: d.ref && o.after_ref === d.ref ? null : o.after_ref,
                  })),
              );
            }}
          />
        ))}
      </ul>
      {groceries.length > 0 && (
        <div className="mt-3 rounded-xl bg-white p-3 dark:bg-stone-900" aria-label="Grocery drafts">
          <h4 className="text-sm font-semibold uppercase tracking-wide text-stone-500">🛒 To your grocery list</h4>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {groceries.map((g, i) => (
              <li key={g} className="flex min-h-9 items-center gap-1 rounded-full bg-stone-100 pl-3 text-sm dark:bg-stone-800">
                {g}
                <button
                  className="flex size-9 items-center justify-center rounded-full text-stone-500"
                  aria-label={`Don't add ${g}`}
                  onClick={() => setGroceries(groceries.filter((_, j) => j !== i))}
                >
                  <IconX width={14} height={14} />
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-stone-500">Goes on this week&rsquo;s list in Meals → Groceries. Ones already there are skipped.</p>
        </div>
      )}
      {memories.length > 0 && (
        <>
          <h4 className="mb-2 mt-3 text-sm font-semibold uppercase tracking-wide text-stone-500">Memories</h4>
          <ul className="space-y-2" aria-label="Memory drafts">
            {memories.map((m, i) => (
              <MemoryDraftRow
                key={i}
                draft={m}
                today={today}
                onChange={(p) => patchMemory(i, p)}
                onRemove={() => setMemories(memories.filter((_, j) => j !== i))}
              />
            ))}
          </ul>
        </>
      )}
      {erase.length > 0 && (
        <div className="mt-3 rounded-xl bg-emerald-50 p-3 dark:bg-emerald-950" aria-label="Already done">
          <h4 className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">✓ Already done: you can erase these from the board</h4>
          <ul className="mt-1 list-inside list-disc text-sm text-emerald-900 dark:text-emerald-200">
            {erase.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-3 flex gap-2">
        <button className="btn-ghost flex-1" onClick={onCancel}>
          {total === 0 ? "Done" : "Cancel"}
        </button>
        <button className="btn-primary flex-[2]" onClick={addAll} disabled={saving || total === 0}>
          {saving ? "Adding…" : `Add all (${total})`}
        </button>
      </div>
      {error && <p className="mt-2 rounded-lg bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
    </div>
  );
}

const GROCERY_REF = "groceries";
const groceryDraft = (today: string): DraftTask => ({
  title: "Get groceries",
  area: "meals",
  priority: 2,
  duration_min: null,
  plan_date: today,
  start_at: null,
  due_at: null,
  notes: null,
  ref: GROCERY_REF,
});

const LENGTHS = [5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 360, 480];
/** The usual lengths, plus whatever Claude guessed if it's something else. */
const lengthsWith = (m: number | null) => (m && !LENGTHS.includes(m) ? [...LENGTHS, m].sort((a, b) => a - b) : LENGTHS);
const minutesLabel = (m: number) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60} hr`);

function DraftRow({
  draft,
  today,
  projects,
  step,
  after,
  onChange,
  onRemove,
  onGroceries,
}: {
  draft: DraftTask;
  today: string;
  projects: string[];
  /** Send it to the grocery list instead. */
  onGroceries?: () => void;
  /** A step of the task above it. */
  step: boolean;
  /** The title of the task this one waits on. */
  after: string | null;
  onChange: (p: Partial<DraftTask>) => void;
  onRemove: () => void;
}) {
  const [editingTime, setEditingTime] = useState(false);
  const meta = AREA_META[draft.area];
  const nextArea = AREAS[(AREAS.indexOf(draft.area) + 1) % AREAS.length];

  return (
    <li className={`rounded-xl bg-white p-2 dark:bg-stone-900 ${step ? "ml-6 border-l-2 border-stone-300 dark:border-stone-600" : ""}`}>
      <div className="flex items-start gap-2">
        {step && (
          <span className="mt-2.5 shrink-0 text-stone-400" aria-label="Step of the task above">
            ↳
          </span>
        )}
        <input
          value={draft.title}
          onChange={(e) => onChange({ title: e.target.value })}
          className="min-h-11 min-w-0 flex-1 rounded-lg bg-transparent px-2 text-base font-medium outline-none focus:bg-stone-100 dark:focus:bg-stone-800"
          aria-label="Task title"
        />
        <button onClick={onRemove} className="btn-ghost min-h-11 px-2" aria-label="Remove">
          <IconX width={18} height={18} />
        </button>
      </div>
      <div className="mt-1 flex flex-wrap gap-1.5 px-1">
        <button onClick={() => onChange({ area: nextArea })} className={`min-h-9 rounded-full px-3 text-sm font-medium ${meta.chip}`}>
          {meta.label}
        </button>
        {editingTime ? (
          <input
            type="time"
            step={900}
            autoFocus
            defaultValue={toTimeInput(draft.start_at)}
            onBlur={(e) => {
              onChange({
                start_at: e.target.value ? fromTimeInput(draft.plan_date, e.target.value) : null,
              });
              setEditingTime(false);
            }}
            className="tnum min-h-9 rounded-full bg-stone-100 px-3 text-sm dark:bg-stone-800"
          />
        ) : (
          <button onClick={() => setEditingTime(true)} className="tnum min-h-9 rounded-full bg-stone-100 px-3 text-sm dark:bg-stone-800">
            {draft.start_at ? formatTimeOf(draft.start_at) : "No time"}
          </button>
        )}
        <button
          onClick={() => {
            const plan_date = draft.plan_date === today ? addDays(today, 1) : today;
            // keep the wall-clock time when moving days
            const start_at = draft.start_at ? fromTimeInput(plan_date, toTimeInput(draft.start_at)) : null;
            onChange({ plan_date, start_at });
          }}
          className="min-h-9 rounded-full bg-stone-100 px-3 text-sm dark:bg-stone-800"
        >
          {prettyDate(draft.plan_date, today)}
        </button>
        <label className="relative flex min-h-9 items-center rounded-full bg-stone-100 text-sm focus-within:ring-2 focus-within:ring-stone-400 dark:bg-stone-800">
          <span className="sr-only">How long for {draft.title || "this task"}</span>
          <select
            value={draft.duration_min ?? ""}
            onChange={(e) => onChange({ duration_min: e.target.value ? Number(e.target.value) : null })}
            className="tnum min-h-9 cursor-pointer appearance-none rounded-full bg-transparent pl-3 pr-7 outline-none"
          >
            <option value="">No length</option>
            {lengthsWith(draft.duration_min).map((m) => (
              <option key={m} value={m}>
                {minutesLabel(m)}
              </option>
            ))}
          </select>
          <span className="pointer-events-none absolute right-2.5 text-xs text-stone-500" aria-hidden>
            ▾
          </span>
        </label>
        <DueChip due={draft.due_at} today={today} name={draft.title} onChange={(due_at) => onChange({ due_at })} />
        {draft.area === "work" && <ProjectChip draft={draft} projects={projects} onChange={onChange} />}
        {!step && <PartOfChip draft={draft} today={today} onChange={onChange} />}
        {onGroceries && (
          <button
            onClick={onGroceries}
            className="min-h-9 rounded-full bg-stone-100 px-3 text-sm text-stone-600 dark:bg-stone-800 dark:text-stone-300"
            aria-label={`Put ${draft.title || "this"} on the grocery list instead`}
          >
            🛒 To groceries
          </button>
        )}
        {after && (
          <button
            onClick={() => onChange({ after_ref: null })}
            className="min-h-9 max-w-full truncate rounded-full bg-violet-100 px-3 text-sm text-violet-900 dark:bg-violet-950 dark:text-violet-200"
            aria-label={`Waits on ${after}. Tap to remove.`}
          >
            ⏳ After: {after} ✕
          </button>
        )}
        {draft.priority === 1 && (
          <button
            onClick={() => onChange({ priority: 2 })}
            className="min-h-9 rounded-full bg-red-100 px-3 text-sm font-medium text-red-800 dark:bg-red-950 dark:text-red-200"
          >
            High
          </button>
        )}
      </div>
    </li>
  );
}

/** Attach a new task to one you already have, as a step of it. */
function PartOfChip({ draft, today, onChange }: { draft: DraftTask; today: string; onChange: (p: Partial<DraftTask>) => void }) {
  const [tasks, setTasks] = useState<PickTask[] | null>(null);
  if (draft.parent_id)
    return (
      <button
        onClick={() => onChange({ parent_id: null, parent_title: null })}
        className="min-h-9 max-w-full truncate rounded-full bg-stone-200 px-3 text-sm dark:bg-stone-700"
        aria-label={`Part of ${draft.parent_title ?? "another task"}. Tap to remove.`}
      >
        ↳ Part of: {draft.parent_title} ✕
      </button>
    );
  if (tasks)
    return (
      <div className="w-full">
        <TaskPicker
          label={`Make ${draft.title || "this task"} a step of`}
          tasks={tasks}
          today={today}
          multiple={false}
          action="Pick"
          onPick={([id]) => {
            onChange({ parent_id: id, parent_title: tasks.find((t) => t.id === id)?.title ?? null });
            setTasks(null);
          }}
          onCancel={() => setTasks(null)}
        />
      </div>
    );
  return (
    <button
      onClick={async () => {
        const { data } = await supabaseBrowser()
          .from("tasks")
          .select("id, title, status, plan_date, parent_id")
          .in("status", ["todo", "doing"])
          .order("plan_date", { nullsFirst: false })
          .limit(400);
        setTasks((data ?? []) as PickTask[]);
      }}
      className="min-h-9 rounded-full bg-stone-100 px-3 text-sm text-stone-600 dark:bg-stone-800 dark:text-stone-300"
      aria-label={`Make ${draft.title || "this task"} part of a task you have`}
    >
      ↳ Part of…
    </button>
  );
}

const NEW = "\u0000new";

/** Which Work project a task goes in: one you have, the heading you typed (made when you add), or none. */
function ProjectChip({
  draft,
  projects,
  onChange,
}: {
  draft: DraftTask;
  projects: string[];
  onChange: (p: Partial<DraftTask>) => void;
}) {
  const current = draft.project ? (projects.find((p) => projectKey(p) === projectKey(draft.project!)) ?? projectName(draft.project)) : "";
  const isNew = !!current && !projects.includes(current);
  return (
    <label className="relative flex min-h-9 items-center rounded-full bg-stone-100 text-sm focus-within:ring-2 focus-within:ring-stone-400 dark:bg-stone-800">
      <span className="sr-only">Project for {draft.title || "this task"}</span>
      <span className="pointer-events-none pl-3" aria-hidden>
        📁
      </span>
      <select
        value={current}
        onChange={(e) => {
          if (e.target.value !== NEW) return onChange({ project: e.target.value || null });
          const name = window.prompt("New project name")?.trim();
          if (name) onChange({ project: projectName(name) });
        }}
        className="min-h-9 max-w-48 cursor-pointer appearance-none truncate rounded-full bg-transparent pl-1.5 pr-7 outline-none"
      >
        <option value="">No project</option>
        {projects.map((p) => (
          <option key={p} value={p}>
            {p}
          </option>
        ))}
        {isNew && <option value={current}>{current} (new)</option>}
        <option value={NEW}>New project…</option>
      </select>
      <span className="pointer-events-none absolute right-2.5 text-xs text-stone-500" aria-hidden>
        ▾
      </span>
    </label>
  );
}

function MemoryDraftRow({
  draft,
  today,
  onChange,
  onRemove,
}: {
  draft: MemoryDraft;
  today: string;
  onChange: (p: Partial<MemoryDraft>) => void;
  onRemove: () => void;
}) {
  const meta = KIND_META[draft.kind];
  const nextKind = MEMORY_KINDS[(MEMORY_KINDS.indexOf(draft.kind) + 1) % MEMORY_KINDS.length];
  return (
    <li className="rounded-xl border border-dashed border-violet-300 bg-white p-2 dark:border-violet-800 dark:bg-stone-900">
      <div className="flex items-start gap-2">
        <input
          value={draft.title}
          onChange={(e) => onChange({ title: e.target.value })}
          className="min-h-11 min-w-0 flex-1 rounded-lg bg-transparent px-2 text-base font-medium outline-none focus:bg-stone-100 dark:focus:bg-stone-800"
          aria-label="Memory title"
        />
        <button onClick={onRemove} className="btn-ghost min-h-11 px-2" aria-label="Remove memory">
          <IconX width={18} height={18} />
        </button>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-1.5 px-1">
        <button
          onClick={() => onChange({ kind: nextKind })}
          className="min-h-9 rounded-full bg-violet-100 px-3 text-sm font-medium text-violet-900 dark:bg-violet-950 dark:text-violet-200"
        >
          {meta.emoji} {meta.label}
        </button>
        <span className="min-h-9 content-center rounded-full bg-stone-100 px-3 text-sm dark:bg-stone-800">
          {prettyDate(draft.happened_on, today)}
        </span>
        {draft.place && <span className="text-sm text-stone-500">{draft.place}</span>}
        {draft.people.length > 0 && <span className="text-sm text-stone-500">with {draft.people.join(", ")}</span>}
      </div>
    </li>
  );
}
