import { NextResponse } from "next/server";
import { z } from "zod";
import { ParseError } from "@/lib/claude";
import { cleanRecipe } from "@/lib/meals-server";
import { supabaseServer } from "@/lib/supabase/server";

export const maxDuration = 60;

const Body = z.union([z.object({ url: z.string().trim().min(8).max(2000) }), z.object({ text: z.string().trim().min(20).max(30_000) })]);

/** Turn a recipe link or pasted text into a clean recipe card (not saved: the page shows it for a check first). */
export async function POST(req: Request) {
  const supabase = await supabaseServer();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Paste a recipe link or the recipe text." }, { status: 400 });
  try {
    return NextResponse.json(await cleanRecipe(body.data));
  } catch (err) {
    if (err instanceof ParseError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("recipe import failed", err);
    return NextResponse.json({ error: "Couldn't read that recipe. Try again." }, { status: 500 });
  }
}
