import { NextResponse } from "next/server";
import { isDayDeadline } from "@/lib/due";
import { meetingKey } from "@/lib/meetings";
import { daysSince, shouldNudgeImport } from "@/lib/money-alerts";
import { inQuiet, scheduledState } from "@/lib/notify-rules";
import { sendToUser, takePushSlot } from "@/lib/push";
import { supabaseAdmin } from "@/lib/supabase/server";
import { addDays, ctMinutesOf, ctToISO, formatTimeOf, todayCT, weekdayIndex } from "@/lib/time";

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
  const result = { reminders: 0, tasks: 0, meetings: 0, digests: 0, weekly: 0, shutdown: 0, money: 0, capped: 0, quiet: 0, muted: 0 };

  // Only people with a device subscribed.
  const { data: subs } = await admin.from("push_subscriptions").select("user_id");
  const people = [...new Set((subs ?? []).map((s) => s.user_id as string))];
  if (!people.length) return NextResponse.json(result);

  const { data: profiles } = await admin
    .from("profiles")
    .select("user_id, home, digest_time, last_digest_on, reminders_on, quiet_start, quiet_end, weekly_day, weekly_time, last_weekly_on, task_remind_min, shutdown_time, last_shutdown_on, meeting_remind_min, meeting_remind_scope")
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

  // 1b. Timed tasks: a heads-up N minutes before start (or before a hard deadline). One push per person.
  const soonest = new Date(now.getTime() + 60 * 60_000).toISOString(); // look an hour ahead at most
  const stale = new Date(now.getTime() - 15 * 60_000).toISOString(); // don't remind about the past
  const { data: timed } = await admin
    .from("tasks")
    .select("id, user_id, title, area, start_at, due_at")
    .in("user_id", people)
    .in("status", ["todo", "doing"])
    .is("reminded_at", null)
    .or(`and(start_at.gte.${stale},start_at.lte.${soonest}),and(due_at.gte.${stale},due_at.lte.${soonest})`)
    .limit(500);
  const dueTasks = new Map<string, { id: string; line: string; at: number }[]>();
  for (const t of timed ?? []) {
    const lead = prefs.get(t.user_id)?.task_remind_min;
    if (lead == null) continue;
    // "Due Friday" (no time) is a day deadline: it shows on the task, it doesn't buzz at 11:44 PM.
    if (!t.start_at && isDayDeadline(t.due_at)) continue;
    const when = t.start_at ?? t.due_at;
    const at = new Date(when).getTime();
    if (at - lead * 60_000 > now.getTime()) continue; // not yet
    // Health task titles stay off the lock screen.
    const title = t.area === "health" ? "Health appointment" : t.title;
    const line = t.start_at ? `${formatTimeOf(t.start_at)}: ${title}` : `Due ${formatTimeOf(t.due_at)}: ${title}`;
    dueTasks.set(t.user_id, [...(dueTasks.get(t.user_id) ?? []), { id: t.id, line, at }]);
  }
  for (const [uid, list] of dueTasks) {
    if (quiet(uid)) {
      result.quiet++;
      continue;
    }
    await admin.from("tasks").update({ reminded_at: now.toISOString() }).in("id", list.map((x) => x.id));
    if (!(await takePushSlot(admin, uid))) {
      result.capped++;
      continue;
    }
    list.sort((a, b) => a.at - b.at);
    const body = list.length === 1 ? list[0].line : `${list[0].line} + ${list.length - 1} more`;
    await sendToUser(admin, uid, { title: "Coming up", body, url: "/today", tag: "task" });
    result.tasks++;
  }

  // 1c. Meetings: a heads-up N minutes before each one starts (Work ones, or all). One push per person.
  const leadOf = new Map((profiles ?? []).filter((p) => p.meeting_remind_min != null).map((p) => [p.user_id as string, p]));
  if (leadOf.size) {
    const { data: evs } = await admin
      .from("events_cache")
      .select("id, user_id, calendar, title, start_at")
      .in("user_id", [...leadOf.keys()])
      .eq("all_day", false)
      .gt("start_at", new Date(now.getTime() - 2 * 60_000).toISOString())
      .lte("start_at", new Date(now.getTime() + 30 * 60_000).toISOString())
      .order("start_at")
      .limit(500);
    const { data: tags } = await admin.from("meeting_tags").select("user_id, title_key, area").in("user_id", [...leadOf.keys()]);
    const areaOf = new Map((tags ?? []).map((t) => [`${t.user_id}|${t.title_key}`, t.area as string | null]));
    const soon = new Map<string, { id: string; start_at: string; line: string }[]>();
    for (const e of evs ?? []) {
      const p = leadOf.get(e.user_id)!;
      if (new Date(e.start_at).getTime() - p.meeting_remind_min * 60_000 > now.getTime()) continue; // not yet
      const area = areaOf.get(`${e.user_id}|${meetingKey(e.title ?? "")}`) ?? (e.calendar === "work" ? "work" : null);
      if (p.meeting_remind_scope !== "all" && area !== "work") continue;
      const title = area === "health" ? "Health appointment" : (e.title ?? "Busy");
      soon.set(e.user_id, [...(soon.get(e.user_id) ?? []), { id: e.id, start_at: e.start_at, line: `${formatTimeOf(e.start_at)}: ${title}` }]);
    }
    for (const [uid, list] of soon) {
      // Each meeting once, even if the next run sees it again.
      const { data: fresh } = await admin
        .from("meeting_reminders")
        .upsert(
          list.map((x) => ({ user_id: uid, event_id: x.id, start_at: x.start_at })),
          { onConflict: "user_id,event_id,start_at", ignoreDuplicates: true },
        )
        .select("event_id");
      const news = list.filter((x) => (fresh ?? []).some((f) => f.event_id === x.id));
      if (!news.length) continue;
      if (quiet(uid)) {
        result.quiet++;
        continue;
      }
      if (!(await takePushSlot(admin, uid))) {
        result.capped++;
        continue;
      }
      const body = news.length === 1 ? news[0].line : `${news[0].line} + ${news.length - 1} more`;
      await sendToUser(admin, uid, { title: "Meeting soon", body, url: `/today#meeting=${encodeURIComponent(news[0].id)}`, tag: "meeting" });
      result.meetings++;
    }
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
            title: p.home === "lists" ? "Plan your week" : "Weekly review",
            body:
              p.home === "lists"
                ? detail
                  ? `${detail}. Time to update your lists.`
                  : "Time to set up this week's lists."
                : detail
                  ? `${detail}. Review the week and pick next week's 3.`
                  : "Review the week and pick next week's 3.",
            url: p.home === "lists" ? "/lists" : "/review",
            tag: "weekly",
          });
          result.weekly++;
        } else result.capped++;
      } else if (st === "due") result.quiet++;
    }
    // 4. Shutdown nudge on workdays, unless shutdown is already done.
    if (p.shutdown_time && weekdayIndex(today) <= 4 && p.last_shutdown_on !== today) {
      const st = scheduledState(nowMin, p.shutdown_time);
      if (st === "missed") await admin.from("profiles").update({ last_shutdown_on: today }).eq("user_id", uid);
      else if (st === "due" && !quiet(uid)) {
        await admin.from("profiles").update({ last_shutdown_on: today }).eq("user_id", uid);
        const [{ data: plan }, { count: open }] = await Promise.all([
          admin.from("day_plans").select("shutdown_done").eq("user_id", uid).eq("plan_date", today).maybeSingle(),
          admin.from("tasks").select("id", { count: "exact", head: true }).eq("user_id", uid).eq("plan_date", today).in("status", ["todo", "doing"]),
        ]);
        if (!plan?.shutdown_done) {
          if (await takePushSlot(admin, uid)) {
            await sendToUser(admin, uid, {
              title: "Time to shut down",
              body: open ? `${open} still open. Two minutes to wrap up the day.` : "All done today. Two minutes to wrap up.",
              url: "/today",
              tag: "shutdown",
            });
            result.shutdown++;
          } else result.capped++;
        }
      } else if (st === "due") result.quiet++;
    }
  }

  // 5. Money: a week since the last Rocket Money import → one nudge at 10 AM, at most once a week.
  //    The push says how long it's been, never amounts or merchants.
  if (scheduledState(nowMin, MONEY_NUDGE_AT) === "due") {
    const { data: ms } = await admin
      .from("money_settings")
      .select("user_id, import_remind, import_nudged_on, last_import_at")
      .in("user_id", people)
      .not("set_up_at", "is", null)
      .eq("import_remind", true);
    for (const m of ms ?? []) {
      const uid = m.user_id as string;
      let last = (m.last_import_at as string | null)?.slice(0, 10) ?? null;
      if (!last) {
        const { data: t } = await admin
          .from("transactions")
          .select("created_at")
          .eq("user_id", uid)
          .in("source", ["csv", "rocket", "import"])
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        last = (t?.created_at as string | undefined)?.slice(0, 10) ?? null;
      }
      if (!shouldNudgeImport(m, last, today)) continue;
      if (quiet(uid)) {
        result.quiet++;
        continue;
      }
      await admin.from("money_settings").update({ import_nudged_on: today }).eq("user_id", uid);
      if (!(await takePushSlot(admin, uid))) {
        result.capped++;
        continue;
      }
      await sendToUser(admin, uid, {
        title: "Money",
        body: `Your last Rocket Money import was ${daysSince(last!, today)} days ago. Export a CSV and import it to stay current.`,
        url: "/money",
        tag: "money-import",
      });
      result.money++;
    }
  }

  return NextResponse.json(result);
}

const MONEY_NUDGE_AT = "10:00";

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

/** "3 meetings, 5 tasks, Top 3 not set. Tap to plan." */
async function todaySummary(admin: Admin, uid: string, today: string) {
  const [{ data: plan }, { count }, { count: meetings }] = await Promise.all([
    admin.from("day_plans").select("top3").eq("user_id", uid).eq("plan_date", today).maybeSingle(),
    admin.from("tasks").select("id", { count: "exact", head: true }).eq("user_id", uid).eq("plan_date", today).in("status", ["todo", "doing"]),
    admin
      .from("events_cache")
      .select("id", { count: "exact", head: true })
      .eq("user_id", uid)
      .eq("all_day", false)
      .gte("start_at", ctToISO(today, 0))
      .lt("start_at", ctToISO(addDays(today, 1), 0)),
  ]);
  const top = (plan?.top3 as string[] | null)?.length ?? 0;
  const parts: string[] = [];
  if (meetings) parts.push(`${meetings} meeting${meetings === 1 ? "" : "s"}`);
  if (count) parts.push(`${count} task${count === 1 ? "" : "s"}`);
  parts.push(top ? `${top} in your Top 3` : "Top 3 not set");
  const autopay = await autopaysTomorrow(admin, uid, today);
  return `${parts.join(", ")}. Tap to plan.${autopay ? ` ${autopay}` : ""}`;
}

// "Netflix autopays tomorrow, $17": a heads-up the day before an autopay bill hits checking.
async function autopaysTomorrow(admin: Admin, uid: string, today: string) {
  const { data } = await admin
    .from("money_entries")
    .select("name, amount, money_recurring!inner(autopay)")
    .eq("user_id", uid)
    .eq("on_date", addDays(today, 1))
    .eq("done", false)
    .eq("settled", false)
    .lt("amount", 0)
    .eq("money_recurring.autopay", true);
  if (!data?.length) return "";
  const total = data.reduce((s, e) => s + Math.abs(Number(e.amount)), 0);
  const usd = `$${total.toLocaleString("en-US", { minimumFractionDigits: total % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
  const who = data.length === 1 ? data[0].name : data.length === 2 ? `${data[0].name} and ${data[1].name}` : `${data.length} bills`;
  return `${who} autopay${data.length === 1 ? "s" : ""} tomorrow, ${usd}.`;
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
