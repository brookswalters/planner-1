import { NextResponse } from "next/server";
import { sendToUser, takePushSlot } from "@/lib/push";
import { supabaseAdmin } from "@/lib/supabase/server";
import { ctMinutesOf, todayCT } from "@/lib/time";

// Runs every 5 minutes (vercel.json). Sends due list reminders and each person's morning digest.
// Never reads Goals. At most 4 pushes per person per day.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const admin = supabaseAdmin();
  const now = new Date();
  const today = todayCT(now);
  const result = { reminders: 0, digests: 0, capped: 0 };

  // Only people with a device subscribed.
  const { data: subs } = await admin.from("push_subscriptions").select("user_id");
  const people = [...new Set((subs ?? []).map((s) => s.user_id as string))];
  if (!people.length) return NextResponse.json(result);

  // 1. Due reminders: one notification per person, however many came due at once.
  const { data: due } = await admin
    .from("list_items")
    .select("id, user_id, text")
    .in("user_id", people)
    .eq("done", false)
    .is("notified_at", null)
    .lte("remind_at", now.toISOString())
    .order("remind_at")
    .limit(500);
  const byUser = new Map<string, { id: string; text: string }[]>();
  for (const d of due ?? []) byUser.set(d.user_id, [...(byUser.get(d.user_id) ?? []), d]);
  for (const [uid, list] of byUser) {
    // Mark first so a slow push can't double-send on the next run.
    await admin.from("list_items").update({ notified_at: now.toISOString() }).in("id", list.map((i) => i.id));
    if (!(await takePushSlot(admin, uid))) {
      result.capped++;
      continue;
    }
    const body = list.length === 1 ? list[0].text : `${list[0].text} + ${list.length - 1} more`;
    await sendToUser(admin, uid, { title: "Reminder", body, url: "/lists", tag: "reminder" });
    result.reminders++;
  }

  // 2. Morning digest at each person's chosen time (Chicago).
  const nowMin = ctMinutesOf(now);
  const { data: profiles } = await admin
    .from("profiles")
    .select("user_id, home, digest_time, last_digest_on")
    .in("user_id", people)
    .not("digest_time", "is", null);
  for (const p of profiles ?? []) {
    const [h, m] = String(p.digest_time).split(":").map(Number);
    if (nowMin < h * 60 + m || p.last_digest_on === today) continue;
    // Don't send a stale "morning" digest late in the day (e.g. right after turning it on at 4pm).
    if (nowMin > h * 60 + m + 120) {
      await admin.from("profiles").update({ last_digest_on: today }).eq("user_id", p.user_id);
      continue;
    }
    await admin.from("profiles").update({ last_digest_on: today }).eq("user_id", p.user_id);
    const body = p.home === "lists" ? await listsDigest(admin, p.user_id) : await todayDigest(admin, p.user_id, today);
    if (!body) continue;
    if (!(await takePushSlot(admin, p.user_id))) {
      result.capped++;
      continue;
    }
    await sendToUser(admin, p.user_id, { title: "Good morning", body, url: "/", tag: "digest" });
    result.digests++;
  }

  return NextResponse.json(result);
}

type Admin = ReturnType<typeof supabaseAdmin>;

async function listsDigest(admin: Admin, uid: string) {
  const [{ data: sections }, { data: items }] = await Promise.all([
    admin.from("list_sections").select("id, title").eq("user_id", uid).order("sort"),
    admin.from("list_items").select("section_id").eq("user_id", uid).eq("done", false),
  ]);
  const counts = new Map<string, number>();
  for (const i of items ?? []) counts.set(i.section_id, (counts.get(i.section_id) ?? 0) + 1);
  const parts = (sections ?? []).filter((s) => counts.get(s.id)).map((s) => `${s.title}: ${counts.get(s.id)}`);
  return parts.length ? parts.slice(0, 4).join(" · ") : null;
}

async function todayDigest(admin: Admin, uid: string, today: string) {
  const [{ data: plan }, { count }] = await Promise.all([
    admin.from("day_plans").select("top3").eq("user_id", uid).eq("plan_date", today).maybeSingle(),
    admin.from("tasks").select("id", { count: "exact", head: true }).eq("user_id", uid).eq("plan_date", today).in("status", ["todo", "doing"]),
  ]);
  const top = (plan?.top3 as string[] | null)?.length ?? 0;
  if (!count) return null;
  return `${count} task${count === 1 ? "" : "s"} today${top ? `, ${top} in your Top 3` : ""}. Open to plan your day.`;
}
