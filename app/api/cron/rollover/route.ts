import { NextResponse } from "next/server";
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
  return NextResponse.json({
    today,
    moved: data,
    revived: revived.data ?? null,
    pet_tasks: pet.data ?? null,
    people_tasks: people.data ?? null,
    money_tasks: money.data ?? null,
  });
}
