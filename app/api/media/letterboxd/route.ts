import { NextResponse } from "next/server";
import { syncLetterboxd } from "@/lib/letterboxd-server";
import { supabaseServer } from "@/lib/supabase/server";

export const maxDuration = 30;

/** "Sync now": read the signed-in person's Letterboxd feed (the daily cron does the same for everyone). */
export async function POST() {
  const supabase = await supabaseServer();
  const { data: claims } = await supabase.auth.getClaims();
  const uid = claims?.claims?.sub;
  if (!uid) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const { data: s } = await supabase.from("media_settings").select("letterboxd_user").maybeSingle();
  if (!s?.letterboxd_user) return NextResponse.json({ error: "Add your Letterboxd username first." }, { status: 400 });
  try {
    return NextResponse.json(await syncLetterboxd(supabase, uid, s.letterboxd_user));
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Sync failed." }, { status: 502 });
  }
}
