import { NextResponse } from "next/server";
import { z } from "zod";
import { parseBrainDump, ParseError } from "@/lib/claude";
import { supabaseServer } from "@/lib/supabase/server";
import { addDays, ctToISO, TZ, todayCT } from "@/lib/time";

export const maxDuration = 60;

const Body = z.object({ text: z.string().trim().min(1).max(8000) });

export async function POST(req: Request) {
  const supabase = await supabaseServer();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Type something first." }, { status: 400 });

  const today = todayCT();
  // Context for de-duplication and scheduling. Goals are never read here.
  const [profileRes, tasksRes, eventsRes] = await Promise.all([
    supabase.from("profiles").select("display_name, parse_hints").maybeSingle(),
    supabase
      .from("tasks")
      .select("title, area, start_at")
      .eq("plan_date", today)
      .in("status", ["todo", "doing"])
      .limit(100),
    supabase
      .from("events_cache")
      .select("title, start_at, end_at, all_day")
      .gte("start_at", ctToISO(today, 0))
      .lt("start_at", ctToISO(addDays(today, 1), 0))
      .order("start_at")
      .limit(50),
  ]);

  const nowLocal = new Date().toLocaleString("en-US", {
    timeZone: TZ,
    weekday: "long",
    hour: "numeric",
    minute: "2-digit",
  });

  try {
    const { tasks, memories } = await parseBrainDump({
      text: body.data.text,
      name: profileRes.data?.display_name?.trim() || "the user",
      hints: profileRes.data?.parse_hints?.trim() || null,
      today,
      nowLocal,
      openTasks: tasksRes.data ?? [],
      events: eventsRes.data ?? [],
    });
    return NextResponse.json({ tasks, memories });
  } catch (err) {
    if (err instanceof ParseError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("parse failed", err);
    return NextResponse.json({ error: "Parsing failed. Try again." }, { status: 500 });
  }
}
