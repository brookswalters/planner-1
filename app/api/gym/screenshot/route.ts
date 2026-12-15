import { NextResponse } from "next/server";
import { z } from "zod";
import { ParseError } from "@/lib/claude";
import { readGymImage } from "@/lib/gym-image";
import { shotExtId, validateGymShot } from "@/lib/gym-shot";
import { supabaseServer } from "@/lib/supabase/server";
import { ctToISO, TZ, todayCT } from "@/lib/time";

export const maxDuration = 60;

async function auth() {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getClaims();
  return { supabase, userId: data?.claims?.sub ?? null };
}

const Read = z.object({
  image: z.string().min(100).max(6_000_000),
  mediaType: z.enum(["image/jpeg", "image/png", "image/webp"]),
});

/** Read a gym app screenshot. Only the image goes to Claude; nothing is saved until the person confirms (PUT). */
export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = Read.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "That image didn't come through. Try again." }, { status: 400 });
  const nowLocal = new Date().toLocaleString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
  try {
    return NextResponse.json({ items: await readGymImage({ data: body.data.image, mediaType: body.data.mediaType }, todayCT(), nowLocal) });
  } catch (err) {
    if (err instanceof ParseError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("gym screenshot read failed", err);
    return NextResponse.json({ error: "Couldn't read that screenshot. Try again." }, { status: 500 });
  }
}

/** Save the items the person kept: visits become workouts (once each), bookings become tasks on their day. */
export async function PUT(req: Request) {
  const { supabase, userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = z.object({ items: z.array(z.unknown()).max(200) }).safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const today = todayCT();
  const items = validateGymShot(body.data.items, today);
  const toMin = (s: string) => +s.slice(0, 2) * 60 + +s.slice(3, 5);

  const visits = items.filter((i) => !i.booked);
  let added = 0;
  if (visits.length) {
    const rows = visits.map((i) => ({
      user_id: userId,
      day: i.date,
      kind: i.kind,
      title: i.title,
      minutes: i.minutes,
      place: i.place,
      source: "screenshot",
      ext_id: shotExtId(i),
      start_at: i.time ? ctToISO(i.date, toMin(i.time)) : null,
    }));
    // One at a time: a visit already imported hits the unique ext_id and is skipped.
    for (const row of rows) {
      const { error } = await supabase.from("gym_workouts").insert(row);
      if (!error) added++;
      else if (error.code !== "23505")
        return NextResponse.json({ error: /kind_check|place/.test(error.message) ? "Run the Gym sauna & screenshots database update first." : error.message }, { status: 500 });
    }
  }

  const bookings = items.filter((i) => i.booked);
  let planned = 0;
  for (const b of bookings) {
    const title = `Gym: ${b.title}`.slice(0, 200);
    const { data: have } = await supabase.from("tasks").select("id").eq("title", title).eq("plan_date", b.date).limit(1);
    if (have?.length) continue;
    const { error } = await supabase.from("tasks").insert({
      user_id: userId,
      title,
      area: "personal",
      plan_date: b.date,
      start_at: b.time ? ctToISO(b.date, toMin(b.time)) : null,
      duration_min: b.minutes ?? 60,
      priority: 2,
      source: "gym",
      notes: b.place,
    });
    if (!error) planned++;
  }
  return NextResponse.json({ added, skipped: visits.length - added, planned });
}
