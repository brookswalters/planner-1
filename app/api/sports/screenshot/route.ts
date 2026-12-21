import { NextResponse } from "next/server";
import { z } from "zod";
import { ParseError } from "@/lib/claude";
import { readSportsShot } from "@/lib/sports-image";
import { supabaseServer } from "@/lib/supabase/server";
import { todayCT } from "@/lib/time";

export const maxDuration = 60;

const Body = z.object({
  mode: z.enum(["fantasy", "slips"]),
  files: z
    .array(z.object({ data: z.string().min(20), mediaType: z.enum(["image/jpeg", "image/png", "image/webp"]) }))
    .min(1)
    .max(6)
    .refine((fs) => fs.reduce((n, f) => n + f.data.length, 0) <= 4_200_000, "Too big"),
});

/** Read screenshots you picked on the Sports page. Only those go to Claude; nothing is saved here. */
export async function POST(req: Request) {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) {
    const big = body.error.issues.some((i) => i.message === "Too big");
    return NextResponse.json({ error: big ? "Those screenshots are too big to send at once. Try fewer." : "Pick 1 to 6 screenshots." }, { status: 400 });
  }
  try {
    const out = await readSportsShot(body.data.mode, body.data.files, todayCT());
    if ("fantasy" in out && !out.fantasy) return NextResponse.json({ error: "Couldn't find a team in that. Is it your league's standings or matchup?" }, { status: 422 });
    if ("slips" in out && !out.slips?.length) return NextResponse.json({ error: "Couldn't find any slips in that." }, { status: 422 });
    return NextResponse.json(out);
  } catch (err) {
    if (err instanceof ParseError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("sports screenshot failed", err);
    return NextResponse.json({ error: "Couldn't read that. Try again." }, { status: 500 });
  }
}
