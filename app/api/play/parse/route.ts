import { NextResponse } from "next/server";
import { z } from "zod";
import { ParseError } from "@/lib/claude";
import { readShare } from "@/lib/play-server";
import { supabaseServer } from "@/lib/supabase/server";

export const maxDuration = 60;

const Body = z.object({ game: z.string().trim().min(1).max(60), text: z.string().trim().min(3).max(2000) });

/** Claude reads a daily game's share text (for games without a built-in parser). */
export async function POST(req: Request) {
  const supabase = await supabaseServer();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Paste the game's share text." }, { status: 400 });
  try {
    return NextResponse.json(await readShare(body.data.game, body.data.text));
  } catch (err) {
    if (err instanceof ParseError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("play parse failed", err);
    return NextResponse.json({ error: "Couldn't read that result. Try again." }, { status: 500 });
  }
}
