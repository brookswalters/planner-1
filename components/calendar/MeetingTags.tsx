"use client";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { AREA_META } from "@/lib/areas";
import { supabaseBrowser } from "@/lib/supabase/client";
import { prettyDate } from "@/lib/time";
import { AREAS, type Area } from "@/lib/types";
import { saveMeetingTag, useMeetingTags } from "./useMeetingTags";

/** Tag a meeting (every one with this name) Work and a project, and add a follow-up task to it. */
export function MeetingTags({ title, day }: { title: string; day: string }) {
  const { userId, today, refresh } = useData();
  const { tagOf } = useMeetingTags();
  const tag = tagOf(title);
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  const [follow, setFollow] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    supabaseBrowser()
      .from("ba_projects")
      .select("id, name")
      .eq("active", true)
      .order("created_at")
      .then(({ data }) => live && setProjects((data ?? []) as { id: string; name: string }[]));
    return () => {
      live = false;
    };
  }, []);
  const area = tag?.area ?? null;
  const set = async (a: Area | null, project: string | null) => setErr(await saveMeetingTag(title, a, project));
  const addFollowUp = async () => {
    const t = follow.trim();
    if (!t || !userId) return;
    const a = area ?? "work";
    const { error } = await supabaseBrowser()
      .from("tasks")
      .insert({
        user_id: userId,
        title: t.slice(0, 200),
        area: a,
        plan_date: today,
        notes: `From “${title}” (${prettyDate(day, today)})`.slice(0, 500),
        ...(a === "work" && tag?.project_id ? { project_id: tag.project_id } : {}),
        source: "meeting",
      });
    if (error) return setErr(error.message);
    setFollow("");
    setErr(null);
    setNote(`Added to today${a === "work" && tag?.project ? ` in ${tag.project}` : ""}${a === "work" ? ". It goes to Notion with your Work tasks." : "."}`);
    await refresh();
  };
  return (
    <div className="space-y-3 rounded-xl bg-stone-50 p-3 dark:bg-stone-950" aria-label="Meeting tag">
      <div>
        <div className="mb-1 text-sm font-medium">Tag every “{title}”</div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Meeting area">
          {AREAS.map((a) => (
            <button
              key={a}
              onClick={() => void set(area === a ? null : a, area === a ? null : (tag?.project_id ?? null))}
              aria-pressed={area === a}
              className={`min-h-9 rounded-full px-3 text-sm ${area === a ? AREA_META[a].chip + " font-semibold ring-2 ring-inset ring-current" : "bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-300"}`}
            >
              {AREA_META[a].label}
            </button>
          ))}
        </div>
      </div>
      {area === "work" && (
        <label className="block text-sm">
          <span className="mb-1 block text-stone-500">Project</span>
          <select className="input" value={tag?.project_id ?? ""} onChange={(e) => void set("work", e.target.value || null)} aria-label="Meeting project">
            <option value="">No project</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void addFollowUp();
        }}
      >
        <input className="input" placeholder="Follow-up task from this meeting" value={follow} onChange={(e) => setFollow(e.target.value)} aria-label="Follow-up task" />
        <button className="btn-outline shrink-0" disabled={!follow.trim()}>
          Add
        </button>
      </form>
      {note && <p className="text-sm text-green-700 dark:text-green-400">{note}</p>}
      {err && <p className="text-sm text-red-600">{err}</p>}
    </div>
  );
}
