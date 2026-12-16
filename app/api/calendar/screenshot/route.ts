import { NextResponse } from "next/server";
import { z } from "zod";
import { readCalendarImage, shotPrefix, shotRows, validateShotEvents } from "@/lib/calendar-image";
import { ParseError } from "@/lib/claude";
import { type EventSeries, occursOn, seriesKey } from "@/lib/event-series";
import { supabaseServer } from "@/lib/supabase/server";
import { TZ, todayCT } from "@/lib/time";

export const maxDuration = 60;

async function auth() {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getClaims();
  return { supabase, userId: data?.claims?.sub ?? null };
}

const Read = z.object({
  image: z.string().min(100).max(6_000_000), // base64
  mediaType: z.enum(["image/jpeg", "image/png", "image/webp"]),
});

/** Read events off a screenshot. Nothing is saved until the person confirms (PUT). */
export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = Read.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "That image didn't come through. Try again." }, { status: 400 });
  const nowLocal = new Date().toLocaleString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
  try {
    const events = await readCalendarImage({ data: body.data.image, mediaType: body.data.mediaType }, todayCT(), nowLocal);
    return NextResponse.json({ events });
  } catch (err) {
    if (err instanceof ParseError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("screenshot read failed", err);
    return NextResponse.json({ error: "Couldn't read that screenshot. Try again." }, { status: 500 });
  }
}

const Cal = z.enum(["work", "personal"]).default("work");
const Save = z.object({ events: z.array(z.unknown()).max(300), calendar: Cal });

/**
 * Save confirmed events. For each day in the screenshot, earlier screenshot events of the same calendar
 * (work or personal) for that day are replaced, so re-uploading an updated week doesn't double up.
 */
export async function PUT(req: Request) {
  const { supabase, userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = Save.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const { calendar } = body.data;
  const events = validateShotEvents(body.data.events);
  const days = [...new Set(events.map((e) => e.date))];

  // Meetings marked as repeating become a series (unless one with the same title and time exists).
  const { data: have } = await supabase.from("event_series").select("id, title, start_time, all_day, freq, first_day, until, skips").eq("calendar", calendar);
  const series = (have ?? []) as Pick<EventSeries, "id" | "title" | "start_time" | "all_day" | "freq" | "first_day" | "until" | "skips">[];
  const known = new Set(series.map((x) => seriesKey(x.title, x.all_day ? null : x.start_time)));
  const fresh = new Map<string, (typeof events)[number]>();
  for (const e of events) {
    if (e.repeats === "none") continue;
    const k = seriesKey(e.title, e.start);
    if (known.has(k)) continue;
    const prev = fresh.get(k);
    if (!prev || e.date < prev.date) fresh.set(k, e);
  }
  if (fresh.size) {
    const { data: made, error } = await supabase
      .from("event_series")
      .insert([...fresh.values()].map((e) => ({ calendar, title: e.title, start_time: e.start, end_time: e.end, all_day: e.all_day, freq: e.repeats, first_day: e.date })))
      .select("id, title, start_time, all_day, freq, first_day, until");
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    series.push(...((made ?? []) as typeof series));
  }

  // One-off meetings, minus the ones a series already puts on that day (no doubles on re-upload).
  const covered = (e: (typeof events)[number]) =>
    e.repeats !== "none" || series.some((x) => seriesKey(x.title, x.all_day ? null : x.start_time) === seriesKey(e.title, e.start) && occursOn(x, e.date));
  const once = events.filter((e) => !covered(e));

  for (const d of days) await supabase.from("events_cache").delete().like("id", `${shotPrefix(userId, calendar, d)}%`);
  const rows = [...new Map(shotRows(userId, once, calendar).map((r) => [r.id, r])).values()];
  if (rows.length) {
    const { error } = await supabase.from("events_cache").upsert(rows, { onConflict: "id" });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (series.length) await supabase.rpc("event_series_fill", { p_today: todayCT() });
  return NextResponse.json({ saved: rows.length, days: days.length, repeating: fresh.size, alreadyRepeating: events.filter((e) => e.repeats === "none" && covered(e)).length });
}

/** Clear screenshot events of one calendar for one day (or all of them). */
export async function DELETE(req: Request) {
  const { supabase, userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), calendar: Cal }).safeParse(await req.json().catch(() => ({})));
  const calendar = body.success ? body.data.calendar : "work";
  const pattern = `${shotPrefix(userId, calendar, body.success && body.data.date ? body.data.date : "%")}%`;
  await supabase.from("events_cache").delete().like("id", pattern);
  return NextResponse.json({ ok: true });
}
