import { NextResponse } from "next/server";
import { z } from "zod";
import { ParseError } from "@/lib/claude";
import { supabaseServer } from "@/lib/supabase/server";
import { resumeBullets } from "@/lib/work-server";

export const maxDuration = 60;

const Body = z.object({
  win_ids: z.array(z.string().uuid()).min(1).max(30),
  role: z.string().trim().max(80).optional(),
});

/** Résumé mode: Claude turns the wins the owner picked into bullets, which are saved and returned. */
export async function POST(req: Request) {
  const supabase = await supabaseServer();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Pick 1 to 30 wins." }, { status: 400 });

  // Read the wins here (RLS: only the caller's own), so only those exact lines reach Claude.
  const { data: rows, error } = await supabase.from("work_wins").select("id, day, text, tags").in("id", body.data.win_ids).order("day");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!rows?.length) return NextResponse.json({ error: "Those wins weren't found." }, { status: 404 });
  const wins = rows.map((w, i) => ({
    n: i + 1,
    id: w.id as string,
    text: w.text as string,
    tags: (w.tags ?? []) as string[],
    month: new Date(`${w.day}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", year: "numeric" }),
  }));

  try {
    const bullets = await resumeBullets(wins, body.data.role || null);
    const insert = bullets.map((b) => ({ text: b.text, win_ids: b.wins.map((n) => wins[n - 1].id) }));
    const { data: saved, error: insErr } = await supabase.from("resume_bullets").insert(insert).select("id, text, win_ids, created_at");
    if (insErr) return NextResponse.json({ error: insErr.message }, { status: 500 });
    return NextResponse.json({ bullets: saved });
  } catch (err) {
    if (err instanceof ParseError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("resume bullets failed", err);
    return NextResponse.json({ error: "Couldn't write bullets. Try again." }, { status: 500 });
  }
}
