import { NextResponse } from "next/server";
import { z } from "zod";
import { cleanFeedUrl, syncFeed } from "@/lib/calendar-sync";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";

export const maxDuration = 30;

async function uid() {
  const { data } = await (await supabaseServer()).auth.getClaims();
  return data?.claims?.sub ?? null;
}

const Add = z.object({
  url: z.string().trim().min(8).max(2000),
  calendar: z.enum(["work", "personal"]),
  label: z.string().trim().max(60).optional(),
});

/** Add a calendar link and pull it right away, so a bad link is caught now. */
export async function POST(req: Request) {
  const userId = await uid();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = Add.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Paste the calendar link." }, { status: 400 });
  const url = cleanFeedUrl(body.data.url);
  if (!url) return NextResponse.json({ error: "Use the calendar's https:// (or webcal://) link." }, { status: 400 });
  const admin = supabaseAdmin();
  const { count } = await admin.from("calendar_feeds").select("id", { count: "exact", head: true }).eq("user_id", userId);
  if ((count ?? 0) >= 6) return NextResponse.json({ error: "That's the most calendars you can add." }, { status: 400 });
  const { data: feed, error } = await admin
    .from("calendar_feeds")
    .insert({ user_id: userId, url, calendar: body.data.calendar, label: body.data.label || (body.data.calendar === "work" ? "Work" : "Personal") })
    .select("id, user_id, calendar, url")
    .single();
  if (error || !feed) return NextResponse.json({ error: error?.message ?? "Couldn't save it." }, { status: 500 });
  const r = await syncFeed(admin, feed);
  if (!r.ok) {
    await admin.from("calendar_feeds").delete().eq("id", feed.id);
    return NextResponse.json({ error: r.error }, { status: 400 });
  }
  return NextResponse.json({ ok: true, events: r.count });
}

/** Remove a calendar (its events go with it). */
export async function DELETE(req: Request) {
  const userId = await uid();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = z.object({ id: z.string().uuid() }).safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  await supabaseAdmin().from("calendar_feeds").delete().eq("id", body.data.id).eq("user_id", userId);
  return NextResponse.json({ ok: true });
}
