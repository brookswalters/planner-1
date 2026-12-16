import { createHash } from "crypto";
import { parseAppleWorkouts, type AppleWorkout } from "@/lib/apple-fitness";
import { parseAppleDaily, type DailyHealth } from "@/lib/apple-health";
import { weekdayOf } from "@/lib/gym";
import { supabaseAdmin } from "@/lib/supabase/server";

// Apple Fitness → Gym. The iPhone sends finished workouts here (Health Auto Export's REST export,
// or a Shortcut). POST with "Authorization: Bearer <token>" from Gym → Apple Fitness.
// A workout already logged by hand the same day (same kind) gets Apple's numbers instead of a
// duplicate; a strength workout on a routine day counts as that routine and finishes its Gym task.
// The same payload can carry sleep, steps and resting heart rate (Health → Sleep & steps).
// Gym and Health data are owner-only and never sent to Claude.

const reply = (msg: string, status = 200) => new Response(msg, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
type Row = { id: string; day: string; kind: string; routine_id: string | null; ext_id: string | null; minutes: number | null; distance_mi: number | null };

export async function POST(req: Request) {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return reply("Missing token. Set it up in Life Hub → Gym → Apple Fitness.", 401);
  const admin = supabaseAdmin();
  const { data: tok } = await admin.from("api_tokens").select("*").eq("token_hash", createHash("sha256").update(token).digest("hex")).maybeSingle();
  if (!tok || tok.scope !== "fitness") return reply("That token doesn't work for workouts. Make one in Life Hub → Gym → Apple Fitness.", 401);
  const userId = tok.user_id as string;

  const raw = await req.text();
  if (raw.length > 5_000_000) return reply("That's too much at once.", 413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return reply("Send the workout as JSON.", 400);
  }
  const workouts = parseAppleWorkouts(body);
  const daily = parseAppleDaily(body);
  if (!workouts.length && !daily.length) return reply("No workouts, sleep or steps in that.", 400);
  await admin.from("api_tokens").update({ last_used_at: new Date().toISOString() }).eq("id", tok.id);
  const healthMsg = daily.length ? await saveDaily(admin, userId, daily) : "";
  if (!workouts.length) return reply(healthMsg);

  const days = [...new Set(workouts.map((w) => w.day))];
  const [{ data: have }, { data: routines }] = await Promise.all([
    admin.from("gym_workouts").select("id, day, kind, routine_id, ext_id, minutes, distance_mi").eq("user_id", userId).in("day", days),
    admin.from("gym_routines").select("id, name, weekdays").eq("user_id", userId).eq("active", true).order("sort"),
  ]);
  const rows = (have ?? []) as Row[];
  let added = 0;
  let updated = 0;
  const routineDays: { routine: string; day: string }[] = [];
  const apple = (w: AppleWorkout) => ({ ext_id: w.ext_id, start_at: w.start_at, calories: w.calories, avg_hr: w.avg_hr });

  for (const w of workouts) {
    // 1. Sent before: refresh the numbers.
    const same = rows.find((r) => r.ext_id === w.ext_id);
    if (same) {
      await admin.from("gym_workouts").update({ ...apple(w), minutes: w.minutes ?? same.minutes, distance_mi: w.distance_mi ?? same.distance_mi }).eq("id", same.id);
      updated++;
      continue;
    }
    // 2. Logged by hand that day: add Apple's numbers to it.
    const manual = rows.find((r) => r.day === w.day && r.kind === w.kind && !r.ext_id);
    if (manual) {
      await admin
        .from("gym_workouts")
        .update({ ...apple(w), minutes: manual.minutes ?? w.minutes, distance_mi: manual.distance_mi ?? w.distance_mi })
        .eq("id", manual.id);
      manual.ext_id = w.ext_id;
      if (manual.routine_id) routineDays.push({ routine: manual.routine_id, day: w.day });
      updated++;
      continue;
    }
    // 3. New. A lift on a routine day that isn't logged yet counts as that routine.
    const routine =
      w.kind === "lift"
        ? ((routines ?? []) as { id: string; name: string; weekdays: number[] }[]).find(
            (r) => r.weekdays.includes(weekdayOf(w.day)) && !rows.some((x) => x.routine_id === r.id && x.day === w.day),
          )
        : undefined;
    const { data: made, error } = await admin
      .from("gym_workouts")
      .insert({
        user_id: userId,
        ...apple(w),
        source: "apple",
        day: w.day,
        kind: w.kind,
        title: routine?.name ?? w.title,
        routine_id: routine?.id ?? null,
        minutes: w.minutes,
        distance_mi: w.distance_mi,
      })
      .select("id, day, kind, routine_id, ext_id, minutes, distance_mi")
      .single();
    if (error || !made) continue; // a duplicate sent twice at once: the unique index keeps one
    rows.push(made as Row);
    if (routine) routineDays.push({ routine: routine.id, day: w.day });
    added++;
  }

  // Today's "Gym: …" task for a routine that's now logged is done (the trigger sees the workout and adds nothing).
  for (const r of routineDays)
    await admin
      .from("tasks")
      .update({ status: "done", completed_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("gym_routine_id", r.routine)
      .eq("plan_date", r.day)
      .in("status", ["todo", "doing"]);
  await admin.from("gym_settings").upsert({ user_id: userId, apple_last_at: new Date().toISOString() }, { onConflict: "user_id", ignoreDuplicates: false });

  if (workouts.length === 1) {
    const w = workouts[0];
    const bits = [w.minutes ? `${w.minutes} min` : "", w.distance_mi ? `${w.distance_mi} mi` : ""].filter(Boolean).join(", ");
    return reply(`${added ? "Logged" : "Updated"} ${w.title}${bits ? ` (${bits})` : ""} in Gym.${healthMsg ? ` ${healthMsg}` : ""}`);
  }
  return reply(`Gym: ${added} new, ${updated} updated.${healthMsg ? ` ${healthMsg}` : ""}`);
}

/** Sleep & steps: one row a day; a new value replaces the old one, a missing one keeps it. */
async function saveDaily(admin: ReturnType<typeof supabaseAdmin>, userId: string, daily: DailyHealth[]) {
  const { data: have } = await admin.from("health_daily").select("*").eq("user_id", userId).in("day", daily.map((d) => d.day));
  const rows = daily.map((d) => {
    const old = (have ?? []).find((h) => h.day === d.day) ?? {};
    const { id: _id, ...keep } = old as Record<string, unknown>;
    void _id;
    return { ...keep, ...d, user_id: userId, updated_at: new Date().toISOString() };
  });
  const { error } = await admin.from("health_daily").upsert(rows, { onConflict: "user_id,day" });
  if (error) {
    console.error("health_daily save failed", error.message);
    return "Sleep & steps couldn't be saved (has the Health update been run?).";
  }
  return `Health: ${daily.length} day${daily.length === 1 ? "" : "s"} of sleep & steps.`;
}
