import { NextResponse } from "next/server";
import { z } from "zod";
import { ParseError } from "@/lib/claude";
import { suggestMeal } from "@/lib/meals-server";
import { supabaseServer } from "@/lib/supabase/server";

export const maxDuration = 60;

const Body = z.object({ fridge: z.array(z.string().trim().min(1).max(100)).max(100) });

/** "What can I make?": Claude picks from your saved recipes first. It sees the fridge list and recipe titles + ingredients only. */
export async function POST(req: Request) {
  const supabase = await supabaseServer();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const { data: recipes, error } = await supabase
    .from("recipes")
    .select("id, title, ingredients, rating")
    .order("rating", { ascending: false, nullsFirst: false })
    .limit(40);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  try {
    const list = (recipes ?? []).map((r) => ({
      id: r.id as string,
      title: r.title as string,
      ingredients: ((r.ingredients ?? []) as { name?: unknown }[]).map((i) => String(i?.name ?? "")).filter(Boolean),
    }));
    return NextResponse.json(await suggestMeal(body.data.fridge, list));
  } catch (err) {
    if (err instanceof ParseError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("meal suggest failed", err);
    return NextResponse.json({ error: "Couldn't get a suggestion. Try again." }, { status: 500 });
  }
}
