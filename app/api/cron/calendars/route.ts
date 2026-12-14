import { NextResponse } from "next/server";
import { syncFeed } from "@/lib/calendar-sync";
import { supabaseAdmin } from "@/lib/supabase/server";

export const maxDuration = 60;

// Every 15 minutes (vercel.json): refresh everyone's calendar links.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const admin = supabaseAdmin();
  const { data: feeds } = await admin.from("calendar_feeds").select("id, user_id, calendar, url").limit(100);
  const results = await Promise.all((feeds ?? []).map((f) => syncFeed(admin, f)));
  return NextResponse.json({ feeds: results.length, failed: results.filter((r) => !r.ok).length });
}
