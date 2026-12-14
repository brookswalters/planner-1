import { NextResponse } from "next/server";
import { inQuiet, scheduledState } from "@/lib/notify-rules";
import { sendToUser, takePushSlot } from "@/lib/push";
import { supabaseAdmin } from "@/lib/supabase/server";
import { addDays, ctMinutesOf, todayCT, weekdayIndex } from "@/lib/time";

// Runs every 5 minutes (vercel.json). Sends due list reminders, the morning summary and the weekly nudge,
// following each person's settings: reminders on/off, quiet hours, daily cap (max 4). Never reads Goals.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const admin = supabaseAdmin();
  const now = new Date();
  const today = todayCT(now);
  const nowMin = ctMinutesOf(now);
  const result = { reminders: 0, digests: 0, weekly: 0, capped: 0, quiet: 0, muted: 0 };

  // Only people with a device subscribed.
  const { data: subs } = await admin.from("push_subscriptions").select("user_id");
  const people = [...new Set((subs ?? []).map((s) => s.user_id as string))];
  if (!people.length) return NextResponse.json(result);

  const { data: profiles } = await admin
    .from("profiles")
    .select("user_id, home, digest_time, last_digest_on, reminders_on, quiet_start, quiet_end, weekly_day, weekly_time, last_weekly_on")
    .in("user_id", people);
  const prefs = new Map((profiles ?? []).map((p) => [p.user_id as string, p]));
  const quiet = (uid: string) => {
    const p = prefs.get(uid);
    return !!p && inQuiet(nowMin, p.quiet_start, p.quiet_end);
  };

  // 1. Due reminders: one notification per person, however many came due at once.
  //    During quiet hours they wait, and go out together when quiet hours end.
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
    if (quiet(uid)) {
      result.quiet++;
      continue;
    }
    // Mark first so a slow push can't double-send on the next run.
    await admin.from("list_items").update({ notified_at: now.toISOString() }).in("id", list.map((i) => i.id));
    if (prefs.get(uid)?.reminders_on === false) {
      result.muted++;
      continue;
    }
    if (!(await takePushSlot(admin, uid))) {
      result.capped++;
      continue;
    }
    const body = list.length === 1 ? list[0].text : `${list[0].text} + ${list.length - 1} more`;
    await sendToUser(admin, uid, { title: "Reminder", body, url: "/lists", tag: "reminder" });
    result.reminders++;
  }

  for (const p of profiles ?? []) {
    const uid = p.user_id as string;

    // 2. Morning summary at their chosen time.
    if (p.last_digest_on !== today) {
      const st = scheduledState(nowMin, p.digest_time);
      if (st === "missed") await admin.from("profiles").update({ last_digest_on: today }).eq("user_id", uid);
      else if (st === "due" && !quiet(uid)) {
        await admin.from("profiles").update({ last_digest_on: today }).eq("user_id", uid);
        const body = p.home === "lists" ? await listsSummary(admin, uid) : await todaySummary(admin, uid, today);
        if (body) {
          if (await takePushSlot(admin, uid)) {
            await sendToUser(admin, uid, { title: "Good morning", body, url: "/", tag: "digest" });
            result.digests++;
          } else result.capped++;
        }
      } else if (st === "due") result.quiet++;
    }

    // 3. Weekly nudge on their chosen day.
    if (p.weekly_day !== null && p.weekly_day === weekdayIndex(today) && p.last_weekly_on !== today) {
      const st = scheduledState(nowMin, p.weekly_time);
      if (st === "missed") await admin.from("profiles").update({ last_weekly_on: today }).eq("user_id", uid);
      else if (st === "due" && !quiet(uid)) {
        await admin.from("profiles").update({ last_weekly_on: today }).eq("user_id", uid);
        const detail = p.home === "lists" ? await listsSummary(admin, uid) : await weekSummary(admin, uid, today);
        if (await takePushSlot(admin, uid)) {
          await sendToUser(admin, uid, {
            title: "Plan your week",
            body: detail ? `${detail}. Time to update your lists.` : "Time to set up this week's lists.",
            url: p.home === "lists" ? "/lists" : "/week",
            tag: "weekly",
          });
          result.weekly++;
        } else result.capped++;
      } else if (st === "due") result.quiet++;
    }
  }

  return NextResponse.json(result);
}

type Admin = ReturnType<typeof supabaseAdmin>;

async function listsSummary(admin: Admin, uid: string) {
  const [{ data: sections }, { data: items }] = await Promise.all([
    admin.from("list_sections").select("id, title").eq("user_id", uid).order("sort"),
    admin.from("list_items").select("section_id").eq("user_id", uid).eq("done", false),
  ]);
  const counts = new Map<string, number>();
  for (const i of items ?? []) counts.set(i.section_id, (counts.get(i.section_id) ?? 0) + 1);
  const parts = (sections ?? []).filter((s) => counts.get(s.id)).map((s) => `${s.title}: ${counts.get(s.id)}`);
  return parts.length ? parts.slice(0, 4).join(" · ") : null;
}

async function todaySummary(admin: Admin, uid: string, today: string) {
  const [{ data: plan }, { count }] = await Promise.all([
    admin.from("day_plans").select("top3").eq("user_id", uid).eq("plan_date", today).maybeSingle(),
    admin.from("tasks").select("id", { count: "exact", head: true }).eq("user_id", uid).eq("plan_date", today).in("status", ["todo", "doing"]),
  ]);
  const top = (plan?.top3 as string[] | null)?.length ?? 0;
  if (!count) return null;
  return `${count} task${count === 1 ? "" : "s"} today${top ? `, ${top} in your Top 3` : ""}. Open to plan your day.`;
}

async function weekSummary(admin: Admin, uid: string, today: string) {
  const { count } = await admin
    .from("tasks")
    .select("id", { count: "exact", head: true })
    .eq("user_id", uid)
    .gte("plan_date", today)
    .lte("plan_date", addDays(today, 6))
    .in("status", ["todo", "doing"]);
  return count ? `${count} task${count === 1 ? "" : "s"} planned this week` : null;
}
