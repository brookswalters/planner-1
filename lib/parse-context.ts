// What the brain dump parser needs to know besides the dump: name, hints, open tasks, today's calendar.
// Server-only. Goals and People are never read here. Work project names are read
// (Work data, sent only in a parse you start).
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ParseContext } from "./claude";
import { addDays, ctToISO, TZ, todayCT } from "./time";

/** allOpen: every open task, not just today's (a whiteboard photo keeps listing things already in the planner). */
export async function parseContext(supabase: SupabaseClient, opts: { allOpen?: boolean } = {}): Promise<Omit<ParseContext, "text" | "image">> {
  const today = todayCT();
  const [profileRes, tasksRes, eventsRes, projectsRes, doneRes] = await Promise.all([
    supabase.from("profiles").select("display_name, parse_hints").maybeSingle(),
    // Money tasks ("Pay Rent ($900)") and Health tasks stay out: that data is never sent to Claude.
    (opts.allOpen
      ? supabase.from("tasks").select("title, area, start_at").not("area", "in", "(money,health)").in("status", ["todo", "doing"]).order("created_at", { ascending: false }).limit(150)
      : supabase.from("tasks").select("title, area, start_at").eq("plan_date", today).not("area", "in", "(money,health)").in("status", ["todo", "doing"]).limit(100)),
    supabase
      .from("events_cache")
      .select("title, start_at, end_at, all_day")
      .gte("start_at", ctToISO(today, 0))
      .lt("start_at", ctToISO(addDays(today, 1), 0))
      .order("start_at")
      .limit(50),
    supabase.from("ba_projects").select("name").eq("active", true).order("created_at").limit(50),
    // A photo also gets what you finished lately, so the review can say which board lines to erase.
    opts.allOpen
      ? supabase
          .from("tasks")
          .select("title")
          .not("area", "in", "(money,health)")
          .eq("status", "done")
          .gte("completed_at", ctToISO(addDays(today, -30), 0))
          .order("completed_at", { ascending: false })
          .limit(100)
      : Promise.resolve({ data: null }),
  ]);
  return {
    name: profileRes.data?.display_name?.trim() || "the user",
    hints: profileRes.data?.parse_hints?.trim() || null,
    today,
    nowLocal: new Date().toLocaleString("en-US", { timeZone: TZ, weekday: "long", hour: "numeric", minute: "2-digit" }),
    openTasks: tasksRes.data ?? [],
    ...(opts.allOpen ? { doneTasks: (doneRes.data ?? []) as { title: string }[] } : {}),
    events: eventsRes.data ?? [],
    projects: (projectsRes.data ?? []).map((p) => p.name as string),
  };
}
