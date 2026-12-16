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
  const { data, error } = await admin.rpc("rollover_tasks", { p_today: today });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  // Repeating list items whose time has come back (ignored if that SQL update hasn't run).
  const revived = await admin.rpc("revive_repeating", { p_today: today });
  // Hank's doses and refills that came due become Dog Care tasks.
  const pet = await admin.rpc("pet_due_tasks", { p_today: today });
  // Birthdays and anniversaries coming up (People) become planning tasks.
  const people = await admin.rpc("people_date_tasks", { p_today: today });
  // Bills coming due (not autopay) become Money tasks; Sundays get the money check-in.
  const money = await admin.rpc("money_tasks", { p_today: today });
  // Home upkeep and cleaning that came due (cleaning kept to each person's daily minutes).
  const home = await admin.rpc("upkeep_tasks", { p_today: today });
  // Tonight's planned dinner (a timed task ending at dinner time) and its morning thaw task.
  const meals = await admin.rpc("meal_tasks", { p_today: today });
  // Skills to learn: on each skill's weekday, its next step becomes a Work task.
  const learning = await admin.rpc("learning_tasks", { p_today: today });
  // Trip to-dos with a date that came due become Personal tasks.
  const trips = await admin.rpc("trip_tasks", { p_today: today });
  // House-hunting checklist steps with a date that came due become Personal tasks.
  const house = await admin.rpc("house_tasks", { p_today: today });
  // Health: med doses, refills and checkups that came due become Health tasks.
  const health = await admin.rpc("health_due_tasks", { p_today: today });
  // Gym routines scheduled today become "Gym: …" Personal tasks; missed ones are cleared.
  const gym = await admin.rpc("gym_tasks", { p_today: today });
  // Car maintenance by miles or time, and registration/inspection/insurance renewals.
  const car = await admin.rpc("car_due_tasks", { p_today: today });
  // Repeating meetings from calendar screenshots: keep the next 8 weeks filled in.
  const series = await admin.rpc("event_series_fill", { p_today: today });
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
    moved: data,
    revived: revived.data ?? null,
    pet_tasks: pet.data ?? null,
    people_tasks: people.data ?? null,
    money_tasks: money.data ?? null,
    card_tasks: cards,
    home_tasks: home.data ?? null,
    meal_tasks: meals.data ?? null,
    learning_tasks: learning.data ?? null,
    trip_tasks: trips.data ?? null,
    house_tasks: house.data ?? null,
    health_tasks: health.data ?? null,
    gym_tasks: gym.data ?? null,
    car_tasks: car.data ?? null,
    meeting_series: series.data ?? null,
    letterboxd_films: films,
  });
}
