import { NextResponse } from "next/server";
import { syncLetterboxd } from "@/lib/letterboxd-server";
import { cardVaultConfigured, cardVaultUserFor, loadQueue, syncShipTasks } from "@/lib/card-vault";
import { supabaseAdmin } from "@/lib/supabase/server";
import { todayCT } from "@/lib/time";

// Vercel cron backstop for rollover (the app also rolls over on first open of the day).
// Vercel sends "Authorization: Bearer $CRON_SECRET".
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const today = todayCT();
  const admin = supabaseAdmin();
  // The day's automatic tasks, in one call that waits for any run from an open app to finish first
  // (so the two can't both add the same task). Before that SQL update: one call per kind, as before.
  const steps = ["rollover_tasks", "pet_due_tasks", "people_date_tasks", "money_tasks", "upkeep_tasks", "meal_tasks", "learning_tasks", "trip_tasks", "health_due_tasks", "car_due_tasks", "event_series_fill", "gym_tasks", "house_tasks"] as const;
  let got: Record<string, unknown> = {};
  const daily = await admin.rpc("daily_tasks", { p_today: today });
  if (!daily.error && daily.data) got = daily.data as Record<string, unknown>;
  else
    for (const f of steps) {
      const r = await admin.rpc(f, { p_today: today });
      if (f === "rollover_tasks" && r.error) return NextResponse.json({ error: r.error.message }, { status: 500 });
      got[f] = r.data ?? null;
    }
  // Repeating list items whose time has come back (ignored if that SQL update hasn't run).
  const revived = await admin.rpc("revive_repeating", { p_today: today });
  // New Letterboxd diary entries (public RSS) for everyone who added a username.
  let films = 0;
  const { data: lb } = await admin.from("media_settings").select("user_id, letterboxd_user").not("letterboxd_user", "is", null);
  for (const s of lb ?? []) {
    try {
      films += (await syncLetterboxd(admin, s.user_id, s.letterboxd_user)).added;
    } catch (err) {
      console.error("letterboxd sync failed", err);
    }
  }
  // Sold cards in Card Vault become "Ship ..." tasks (only for people with a Card Vault account).
  let cards = 0;
  if (cardVaultConfigured()) {
    const { data: people } = await admin.from("profiles").select("user_id");
    for (const p of people ?? []) {
      try {
        const { data: u } = await admin.auth.admin.getUserById(p.user_id);
        const cvUid = await cardVaultUserFor(u.user?.email);
        if (!cvUid) continue;
        const r = await syncShipTasks(admin, p.user_id, cvUid, await loadQueue(cvUid, today), today);
        cards += r.added;
      } catch (err) {
        console.error("card vault sync failed", err);
      }
    }
  }
  return NextResponse.json({
    today,
    moved: got.rollover_tasks ?? null,
    revived: revived.data ?? null,
    pet_tasks: got.pet_due_tasks ?? null,
    people_tasks: got.people_date_tasks ?? null,
    money_tasks: got.money_tasks ?? null,
    card_tasks: cards,
    home_tasks: got.upkeep_tasks ?? null,
    meal_tasks: got.meal_tasks ?? null,
    learning_tasks: got.learning_tasks ?? null,
    trip_tasks: got.trip_tasks ?? null,
    house_tasks: got.house_tasks ?? null,
    health_tasks: got.health_due_tasks ?? null,
    gym_tasks: got.gym_tasks ?? null,
    car_tasks: got.car_due_tasks ?? null,
    meeting_series: got.event_series_fill ?? null,
    letterboxd_films: films,
  });
}
