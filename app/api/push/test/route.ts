import { NextResponse } from "next/server";
import { pushConfigured, sendToUser } from "@/lib/push";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";

/** Send a test notification to the signed-in person's devices. Doesn't count toward the daily cap. */
export async function POST() {
  const { data } = await (await supabaseServer()).auth.getClaims();
  const uid = data?.claims?.sub;
  if (!uid) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!pushConfigured()) return NextResponse.json({ error: "Notifications aren't set up on the server yet (VAPID keys missing)." }, { status: 500 });
  const sent = await sendToUser(supabaseAdmin(), uid, { title: "Notifications are on ✓", body: "Reminders will show up here.", url: "/", tag: "test" });
  if (!sent) return NextResponse.json({ error: "No device is subscribed. Tap Turn on first." }, { status: 404 });
  return NextResponse.json({ sent });
}
