"use client";
import { useEffect, useRef, useState } from "react";
import { useData } from "@/components/DataProvider";
import { IconSparkle, IconX } from "@/components/icons";
import { AREA_META } from "@/lib/areas";
import { SiriInbox } from "./SiriInbox";
import { addDays, formatTimeOf, fromTimeInput, prettyDate, toTimeInput } from "@/lib/time";
import { KIND_META, MEMORY_KINDS, type MemoryDraft } from "@/lib/memories";
import { supabaseBrowser } from "@/lib/supabase/client";
import { AREAS, type DraftTask } from "@/lib/types";

const DRAFT_KEY = "lifehub:dump-draft";

/**
 * A plain <textarea> on purpose: iPad Scribble and iOS dictation both work in it
 * without any extra code.
 */
export function BrainDump() {
  const { addTasks, today, userId } = useData();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<DraftTask[] | null>(null);
  const [memories, setMemories] = useState<MemoryDraft[]>([]);
  const [saving, setSaving] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    // Restore an unsent draft (client-only storage, so it can't be read during SSR).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setText(localStorage.getItem(DRAFT_KEY) ?? "");
  }, []);
  useEffect(() => {
    localStorage.setItem(DRAFT_KEY, text);
  }, [text]);

  const organize = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/parse", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? `Parse failed (${res.status})`);
      const tasks = (json.tasks ?? []) as DraftTask[];
      const mems = (json.memories ?? []) as MemoryDraft[];
      if (!tasks.length && !mems.length) setError("Didn't find anything to do in that. Try again with a bit more detail?");
      else {
        setDrafts(tasks);
        setMemories(mems);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const total = (drafts?.length ?? 0) + memories.length;
  const addAll = async () => {
    if (!total) return;
    setSaving(true);
    let err = drafts?.length ? await addTasks(drafts) : null;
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
    setDrafts(null);
    setMemories([]);
    setText("");
  };
  const patchMemory = (i: number, p: Partial<MemoryDraft>) => setMemories((list) => list.map((m, j) => (j === i ? { ...m, ...p } : m)));

  const patch = (i: number, p: Partial<DraftTask>) =>
    setDrafts((d) => d && d.map((t, j) => (j === i ? { ...t, ...p } : t)));

  return (
    <section className="card p-3" aria-label="Brain dump">
      <SiriInbox
        onUse={(t) => {
          setText((cur) => (cur.trim() ? `${cur.trimEnd()}\n${t}` : t));
          ref.current?.focus();
        }}
      />
      <textarea
        ref={ref}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            organize();
          }
        }}
        placeholder="What's on today?"
        rows={3}
        className="block min-h-24 w-full resize-y rounded-xl bg-transparent p-2 text-lg leading-relaxed outline-none placeholder:text-stone-400"
        aria-label="What's on today?"
      />
      <div className="flex items-center justify-between gap-2 px-1">
        <span className="text-xs text-stone-400">Type, dictate, or write with Pencil. Messy is fine.</span>
        <button className="btn-primary" onClick={organize} disabled={busy || !text.trim()}>
          <IconSparkle width={18} height={18} className={busy ? "animate-spin" : ""} />
          {busy ? "Organizing…" : "Organize"}
        </button>
      </div>
      {error && <p className="mt-2 rounded-lg bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}

      {drafts && (
        <div className="mt-3 rounded-2xl border border-stone-200 bg-stone-50 p-3 dark:border-stone-700 dark:bg-stone-950" aria-label="Review tray">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="font-semibold">
              Review{" "}
              {[
                drafts.length ? `${drafts.length} task${drafts.length === 1 ? "" : "s"}` : "",
                memories.length ? `${memories.length} memor${memories.length === 1 ? "y" : "ies"}` : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            </h3>
            <span className="text-xs text-stone-500">Tap a chip to fix it</span>
          </div>
          <ul className="space-y-2">
            {drafts.map((d, i) => (
              <DraftRow key={i} draft={d} today={today} onChange={(p) => patch(i, p)} onRemove={() => setDrafts(drafts.filter((_, j) => j !== i))} />
            ))}
          </ul>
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
          <div className="mt-3 flex gap-2">
            <button
              className="btn-ghost flex-1"
              onClick={() => {
                setDrafts(null);
                setMemories([]);
              }}
            >
              Cancel
            </button>
            <button className="btn-primary flex-[2]" onClick={addAll} disabled={saving || total === 0}>
              {saving ? "Adding…" : `Add all (${total})`}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function DraftRow({
  draft,
  today,
  onChange,
  onRemove,
}: {
  draft: DraftTask;
  today: string;
  onChange: (p: Partial<DraftTask>) => void;
  onRemove: () => void;
}) {
  const [editingTime, setEditingTime] = useState(false);
  const meta = AREA_META[draft.area];
  const nextArea = AREAS[(AREAS.indexOf(draft.area) + 1) % AREAS.length];

  return (
    <li className="rounded-xl bg-white p-2 dark:bg-stone-900">
      <div className="flex items-start gap-2">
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
              onChange({ start_at: e.target.value ? fromTimeInput(draft.plan_date, e.target.value) : null });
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
        {draft.duration_min ? (
          <span className="tnum flex min-h-9 items-center rounded-full px-2 text-sm text-stone-500">{draft.duration_min}m</span>
        ) : null}
        {draft.priority === 1 && (
          <button onClick={() => onChange({ priority: 2 })} className="min-h-9 rounded-full bg-red-100 px-3 text-sm font-medium text-red-800 dark:bg-red-950 dark:text-red-200">
            High
          </button>
        )}
      </div>
    </li>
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
        <span className="min-h-9 content-center rounded-full bg-stone-100 px-3 text-sm dark:bg-stone-800">{prettyDate(draft.happened_on, today)}</span>
        {draft.place && <span className="text-sm text-stone-500">{draft.place}</span>}
        {draft.people.length > 0 && <span className="text-sm text-stone-500">with {draft.people.join(", ")}</span>}
      </div>
    </li>
  );
}
