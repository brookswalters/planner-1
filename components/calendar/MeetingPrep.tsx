"use client";
import { useCallback, useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { meetingKey } from "@/lib/meetings";
import { supabaseBrowser } from "@/lib/supabase/client";
import { prettyDate } from "@/lib/time";

type Open = { id: string; title: string };
type Prep = { project: Open[]; last: { day: string; items: Open[] } | null };

/**
 * Before a Work meeting: the linked project's open tasks, and action items from the last time this
 * meeting met that aren't done yet. Read from your own data; nothing goes to Claude.
 */
export function MeetingPrep({ title, day, projectId, project }: { title: string; day: string; projectId: string | null; project: string | null }) {
  const { refresh, today } = useData();
  const [prep, setPrep] = useState<Prep | null>(null);

  const load = useCallback(async () => {
    const sb = supabaseBrowser();
    const [proj, notes] = await Promise.all([
      projectId
        ? sb.from("tasks").select("id, title").eq("project_id", projectId).in("status", ["todo", "doing"]).order("created_at").limit(8)
        : Promise.resolve({ data: [] as Open[] }),
      sb.from("meeting_notes").select("day, notion_page_id").eq("title_key", meetingKey(title)).lt("day", day).order("day", { ascending: false }).limit(1),
    ]);
    let last: Prep["last"] = null;
    const note = notes.data?.[0];
    if (note) {
      const { data: links } = await sb.from("meeting_action_items").select("task_id").eq("page_id", note.notion_page_id).not("task_id", "is", null);
      const ids = (links ?? []).map((l) => l.task_id as string);
      const { data: open } = ids.length
        ? await sb.from("tasks").select("id, title").in("id", ids).in("status", ["todo", "doing"]).order("created_at")
        : { data: [] as Open[] };
      last = { day: note.day as string, items: (open ?? []) as Open[] };
    }
    const fromLast = new Set((last?.items ?? []).map((t) => t.id));
    setPrep({ project: ((proj.data ?? []) as Open[]).filter((t) => !fromLast.has(t.id)), last });
  }, [title, day, projectId]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  const done = async (id: string) => {
    await supabaseBrowser().from("tasks").update({ status: "done", completed_at: new Date().toISOString() }).eq("id", id);
    await load();
    await refresh();
  };

  if (!prep) return null;
  const empty = !prep.project.length && !prep.last?.items.length;
  return (
    <section className="rounded-xl border border-teal-200 bg-teal-50/60 p-3 dark:border-teal-900 dark:bg-teal-950/40" aria-label="Meeting prep">
      <div className="text-sm font-medium">Before this meeting</div>
      {empty && <p className="mt-1 text-sm text-stone-500">Nothing open{project ? ` in ${project}` : ""}. You&apos;re all caught up.</p>}
      {prep.last && prep.last.items.length > 0 && (
        <div className="mt-2">
          <div className="text-xs uppercase tracking-wide text-stone-500">Still open from {prettyDate(prep.last.day, today)}</div>
          <PrepList items={prep.last.items} label="Open action items from last time" onDone={done} />
        </div>
      )}
      {prep.project.length > 0 && (
        <div className="mt-2">
          <div className="text-xs uppercase tracking-wide text-stone-500">Open in {project ?? "the project"}</div>
          <PrepList items={prep.project} label="Open project tasks" onDone={done} />
        </div>
      )}
    </section>
  );
}

function PrepList({ items, label, onDone }: { items: Open[]; label: string; onDone: (id: string) => Promise<void> }) {
  return (
    <ul className="mt-1" aria-label={label}>
      {items.map((t) => (
        <li key={t.id}>
          <label className="flex min-h-10 items-center gap-3 text-sm">
            <input type="checkbox" className="h-5 w-5 accent-teal-700" onChange={() => void onDone(t.id)} aria-label={`Done: ${t.title}`} />
            <span>{t.title}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}
