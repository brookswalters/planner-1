"use client";
import { useCallback, useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { meetingKey } from "@/lib/meetings";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Area } from "@/lib/types";

export type MeetingTag = { area: Area; project_id: string | null; project: string | null };
const CHANGED = "lifehub:meeting-tags";

/** Your meeting tags by meeting name, kept fresh across screens. */
export function useMeetingTags() {
  const { userId } = useData();
  const [tags, setTags] = useState<Map<string, MeetingTag>>(new Map());
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    supabaseBrowser()
      .from("meeting_tags")
      .select("title_key, area, project_id, ba_projects(name)")
      .then(({ data }) => {
        if (!live) return;
        const m = new Map<string, MeetingTag>();
        for (const r of (data ?? []) as unknown as { title_key: string; area: Area; project_id: string | null; ba_projects: { name: string } | null }[])
          m.set(r.title_key, { area: r.area, project_id: r.project_id, project: r.ba_projects?.name ?? null });
        setTags(m);
      });
    const again = () => setN((x) => x + 1);
    window.addEventListener(CHANGED, again);
    return () => {
      live = false;
      window.removeEventListener(CHANGED, again);
    };
  }, [userId, n]);
  const tagOf = useCallback((title: string | null | undefined) => tags.get(meetingKey(title)), [tags]);
  return { tags, tagOf };
}

/** Save (or clear, with area null) the tag for every meeting with this name. */
export async function saveMeetingTag(title: string, area: Area | null, project_id: string | null) {
  const supabase = supabaseBrowser();
  const title_key = meetingKey(title);
  const { error } = area
    ? await supabase.from("meeting_tags").upsert({ title_key, area, project_id: area === "work" ? project_id : null }, { onConflict: "user_id,title_key" })
    : await supabase.from("meeting_tags").delete().eq("title_key", title_key);
  window.dispatchEvent(new Event(CHANGED));
  return error?.message ?? null;
}
