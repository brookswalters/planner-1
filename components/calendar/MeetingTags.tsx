"use client";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { AREA_META } from "@/lib/areas";
import { supabaseBrowser } from "@/lib/supabase/client";
import { prettyDate } from "@/lib/time";
import { AREAS, type Area } from "@/lib/types";
import { openNotion, useNotionHub } from "@/components/work/notionHub";
import { isOneOnOne, meetingKey } from "@/lib/meetings";
import { MeetingPrep } from "./MeetingPrep";
import { OneOnOneTopics } from "@/components/work/OneOnOneTopics";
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
  const hub = useNotionHub();
  const [notesUrl, setNotesUrl] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  useEffect(() => {
    if (!hub?.meetings_ds) return;
    let live = true;
    supabaseBrowser()
      .from("meeting_notes")
      .select("url")
      .eq("title_key", meetingKey(title))
      .eq("day", day)
      .maybeSingle()
      .then(({ data }) => live && setNotesUrl((data?.url as string | undefined) ?? null));
    return () => {
      live = false;
    };
  }, [hub?.meetings_ds, title, day]);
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
      {area === "work" && <MeetingPrep title={title} day={day} projectId={tag?.project_id ?? null} project={tag?.project ?? null} />}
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
      {hub?.meetings_ds && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            className="btn-outline text-sm"
            disabled={opening}
            onClick={async () => {
              setOpening(true);
              const j = await openNotion({ action: "meeting-note", title, day, project_id: area === "work" ? tag?.project_id : null });
              setOpening(false);
              if (j.error) return setErr(j.error);
              setNotesUrl(j.url ?? null);
              if (j.carried) setNote(`Carried over ${j.carried} open action item${j.carried === 1 ? "" : "s"} from last time.`);
            }}
          >
            {opening ? "Opening…" : notesUrl ? "📝 Open meeting notes" : "📝 Start notes in Notion"}
          </button>
          {notesUrl && (
            <a className="text-sm text-stone-500 underline" href={notesUrl} target="_blank" rel="noreferrer">
              Notes link ↗
            </a>
          )}
        </div>
      )}
      {note && <p className="text-sm text-green-700 dark:text-green-400">{note}</p>}
      {err && <p className="text-sm text-red-600">{err}</p>}
      {/* Your 1 on 1: the topics you've saved, and one tap to put them on a Notion page */}
      {isOneOnOne(title) && <OneOnOneTopics onSent={() => {}} />}
    </div>
  );
}
