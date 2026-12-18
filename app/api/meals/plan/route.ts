import { NextResponse } from "next/server";
import { z } from "zod";
import { ParseError } from "@/lib/claude";
import { planWeek } from "@/lib/meals-server";
import { supabaseServer } from "@/lib/supabase/server";
import { addDays, todayCT } from "@/lib/time";

export const maxDuration = 60;

const Body = z.object({ week: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });
const WEEKDAY = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** "Plan my week": Claude suggests dinners for this week's open days (today on). Nothing is saved; you check them first. */
export async function POST(req: Request) {
  const supabase = await supabaseServer();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const week = body.data.week;
  const today = todayCT();
  const [recR, planR, recentR, fridgeR] = await Promise.all([
    supabase.from("recipes").select("id, title, ingredients, prep_min, cook_min, rating").order("rating", { ascending: false, nullsFirst: false }).limit(60),
    supabase.from("meal_plan").select("day").eq("slot", "dinner").gte("day", week).lte("day", addDays(week, 6)),
    supabase.from("meal_plan").select("recipe_id, custom").eq("slot", "dinner").gte("day", addDays(week, -14)).lt("day", week),
    supabase.from("pantry_items").select("name"),
  ]);
  if (recR.error) return NextResponse.json({ error: recR.error.message }, { status: 500 });
  const taken = new Set((planR.data ?? []).map((p) => p.day as string));
  const openDays = [...Array(7).keys()]
    .map((i) => ({ day: addDays(week, i), weekday: WEEKDAY[i] }))
    .filter((d) => d.day >= today && !taken.has(d.day));
  if (!openDays.length) return NextResponse.json({ picks: [], note: "Every dinner this week is already planned." });
  const recipes = (recR.data ?? []).map((r) => ({
    id: r.id as string,
    title: r.title as string,
    minutes: (Number(r.prep_min) || 0) + (Number(r.cook_min) || 0) || null,
    ingredients: ((r.ingredients ?? []) as { name?: unknown }[]).map((i) => String(i?.name ?? "")).filter(Boolean),
    rating: (r.rating as number | null) ?? null,
  }));
  if (recipes.length < 2) return NextResponse.json({ picks: [], note: "Save a few recipes first." });
  const titleOf = new Map(recipes.map((r) => [r.id, r.title]));
  const recent = [...new Set((recentR.data ?? []).map((p) => (p.recipe_id ? titleOf.get(p.recipe_id as string) : (p.custom as string | null)) ?? "").filter(Boolean))];
  try {
    const picks = await planWeek(openDays, recipes, recent, (fridgeR.data ?? []).map((f) => f.name as string));
    return NextResponse.json({ picks, note: picks.length ? null : "Claude didn't find a good plan. Try again." });
  } catch (err) {
    if (err instanceof ParseError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("plan week failed", err);
    return NextResponse.json({ error: "Couldn't plan the week. Try again." }, { status: 500 });
  }
}
