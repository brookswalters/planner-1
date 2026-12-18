"use client";
import { useEffect, useMemo, useState } from "react";
import { useMeetingTags } from "@/components/calendar/useMeetingTags";
import { meetingKey } from "@/lib/meetings";
import { supabaseBrowser } from "@/lib/supabase/client";
import { addDays, ctToISO, weekDates } from "@/lib/time";
import { weekRecapText, type WeekRecapSrc } from "@/lib/work";
import { openNotion, useNotionHub } from "./notionHub";
import { CopyButton, H2 } from "./WorkView";
import type { WorkApi } from "./useWork";

const short = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

type Loaded = {
  week: string;
  done: { title: string; project_id: string | null }[];
  events: { title: string | null; calendar: string | null }[];
  open: { title: string; meeting: string | null }[];
};

/** This week at work, as a status update you can copy. Built from your own data on this device. */
export function WeekRecap({ w }: { w: WorkApi }) {
  const [week, setWeek] = useState(() => weekDates(w.today)[0]);
  const [data, setData] = useState<Loaded | null>(null);
  const { tagOf } = useMeetingTags();
  const hub = useNotionHub();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<{ url: string } | { error: string } | null>(null);

  useEffect(() => {
    let live = true;
    const sb = supabaseBrowser();
    const from = ctToISO(week, 0);
    const to = ctToISO(addDays(week, 7), 0);
    void (async () => {
      const [doneR, evR, linkR] = await Promise.all([
        sb.from("tasks").select("title, project_id").eq("area", "work").eq("status", "done").gte("completed_at", from).lt("completed_at", to).order("completed_at").limit(300),
        sb.from("events_cache").select("title, calendar").eq("all_day", false).gte("start_at", from).lt("start_at", to).limit(500),
        sb.from("meeting_action_items").select("task_id, page_id").not("task_id", "is", null).limit(500),
      ]);
      const links = (linkR.data ?? []) as { task_id: string; page_id: string }[];
      let open: Loaded["open"] = [];
      if (links.length) {
        const [tR, nR] = await Promise.all([
          sb.from("tasks").select("id, title").in("id", links.map((l) => l.task_id)).in("status", ["todo", "doing"]),
          sb.from("meeting_notes").select("title_key, notion_page_id").in("notion_page_id", [...new Set(links.map((l) => l.page_id))]),
        ]);
        const meetingOf = new Map(((nR.data ?? []) as { title_key: string; notion_page_id: string }[]).map((n) => [n.notion_page_id, cap(n.title_key)]));
        const pageOf = new Map(links.map((l) => [l.task_id, l.page_id]));
        open = ((tR.data ?? []) as { id: string; title: string }[]).map((t) => ({ title: t.title, meeting: meetingOf.get(pageOf.get(t.id)!) ?? null }));
      }
      if (live) setData({ week, done: (doneR.data ?? []) as Loaded["done"], events: (evR.data ?? []) as Loaded["events"], open });
    })();
    return () => {
      live = false;
    };
  }, [week]);

  const src: WeekRecapSrc | null = useMemo(() => {
    if (!data || data.week !== week) return null;
    const names = new Map(w.projects.map((p) => [p.id, p.name]));
    const end = addDays(week, 6);
    const meetings = new Map<string, { title: string; count: number }>();
    for (const e of data.events) {
      const t = (e.title ?? "").trim();
      if (!t) continue;
      const tag = tagOf(t);
      if (!(tag ? tag.area === "work" : e.calendar === "work")) continue;
      const k = meetingKey(t);
      meetings.set(k, { title: meetings.get(k)?.title ?? t, count: (meetings.get(k)?.count ?? 0) + 1 });
    }
    return {
      label: `Week of ${short(week)}`,
      done: data.done.map((t) => ({ title: t.title, project: t.project_id ? (names.get(t.project_id) ?? null) : null })),
      wins: w.wins.filter((x) => x.day >= week && x.day <= end).map((x) => ({ text: x.text })),
      openActions: data.open,
      meetings: [...meetings.values()].sort((a, b) => b.count - a.count || a.title.localeCompare(b.title)),
      oncall: w.incidents.filter((i) => i.happened_on >= week && i.happened_on <= end).length,
    };
  }, [data, week, w.projects, w.wins, w.incidents, tagOf]);

  const thisWeek = weekDates(w.today)[0];
  const text = src ? weekRecapText(src) : "";
  return (
    <section className="card space-y-3 p-4" aria-label="Week recap">
      <div className="flex flex-wrap items-center gap-2">
        <H2>Week recap</H2>
        <div className="ml-auto flex items-center gap-1">
          <button className="btn-ghost h-11 w-11 px-0" aria-label="Previous week" onClick={() => (setWeek(addDays(week, -7)), setSaved(null))}>
            ‹
          </button>
          <span className="tnum min-w-28 text-center text-sm">{week === thisWeek ? "This week" : `Week of ${short(week)}`}</span>
          <button className="btn-ghost h-11 w-11 px-0" aria-label="Next week" disabled={week >= thisWeek} onClick={() => (setWeek(addDays(week, 7)), setSaved(null))}>
            ›
          </button>
        </div>
      </div>
      {!src ? (
        <p className="text-sm text-stone-500">Loading…</p>
      ) : (
        <>
          <pre className="whitespace-pre-wrap rounded-xl bg-stone-50 p-3 font-sans text-sm dark:bg-stone-950" aria-label="Recap text">
            {text}
          </pre>
          <div className="flex flex-wrap items-center gap-2">
            <CopyButton text={() => text} label="Copy for a status update" className="btn-primary" />
            {hub?.docs_ds && (
              <button
                className="btn-outline"
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  setSaved(null);
                  const j = await openNotion({ action: "week-recap", week, text });
                  setSaving(false);
                  setSaved(j.error ? { error: j.error } : { url: j.url! });
                }}
              >
                {saving ? "Saving…" : "📝 Save to Notion"}
              </button>
            )}
            <span className="text-xs text-stone-500">Work tasks finished, wins, Work meetings and action items still open.</span>
          </div>
          {saved && "url" in saved && (
            <p className="text-sm text-green-700 dark:text-green-400" role="status">
              Saved to your Notion documents.{" "}
              <a className="underline" href={saved.url} target="_blank" rel="noreferrer">
                Open it ↗
              </a>
            </p>
          )}
          {saved && "error" in saved && <p className="text-sm text-red-600">{saved.error}</p>}
        </>
      )}
    </section>
  );
}
