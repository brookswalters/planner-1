import { NextResponse } from "next/server";
import { syncFeed } from "@/lib/calendar-sync";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";

export const maxDuration = 30;

/** On app open: refresh this person's calendars if they're more than 5 minutes old. */
export async function POST() {
  const { data } = await (await supabaseServer()).auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const admin = supabaseAdmin();
  const stale = new Date(Date.now() - 5 * 60_000).toISOString();
  const { data: feeds } = await admin
    .from("calendar_feeds")
    .select("id, user_id, calendar, url, last_fetched_at")
    .eq("user_id", userId)
    .or(`last_fetched_at.is.null,last_fetched_at.lt.${stale}`);
  const results = await Promise.all((feeds ?? []).map((f) => syncFeed(admin, f)));
  return NextResponse.json({ refreshed: results.length });
}
