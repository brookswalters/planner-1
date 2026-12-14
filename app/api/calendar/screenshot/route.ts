import { NextResponse } from "next/server";
import { z } from "zod";
import { readCalendarImage, shotRows, validateShotEvents } from "@/lib/calendar-image";
import { ParseError } from "@/lib/claude";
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

const Save = z.object({ events: z.array(z.unknown()).max(300) });

/**
 * Save confirmed events. For each day in the screenshot, earlier screenshot events for that day are
 * replaced, so re-uploading an updated week doesn't double up.
 */
export async function PUT(req: Request) {
  const { supabase, userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = Save.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const events = validateShotEvents(body.data.events);
  const days = [...new Set(events.map((e) => e.date))];
  for (const d of days) await supabase.from("events_cache").delete().like("id", `shot|${userId}|${d}|%`);
  const rows = [...new Map(shotRows(userId, events).map((r) => [r.id, r])).values()];
  if (rows.length) {
    const { error } = await supabase.from("events_cache").upsert(rows, { onConflict: "id" });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ saved: rows.length, days: days.length });
}

/** Clear screenshot events for one day (or all of them). */
export async function DELETE(req: Request) {
  const { supabase, userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).safeParse(await req.json().catch(() => ({})));
  const pattern = body.success && body.data.date ? `shot|${userId}|${body.data.date}|%` : `shot|${userId}|%`;
  await supabase.from("events_cache").delete().like("id", pattern);
  return NextResponse.json({ ok: true });
}
