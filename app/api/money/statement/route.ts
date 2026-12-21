import { NextResponse } from "next/server";
import { z } from "zod";
import { ParseError } from "@/lib/claude";
import { readStatement } from "@/lib/statement-image";
import { supabaseServer } from "@/lib/supabase/server";
import { todayCT } from "@/lib/time";

export const maxDuration = 120;

const Body = z.object({
  files: z
    .array(z.object({ data: z.string().min(20), mediaType: z.enum(["image/jpeg", "image/png", "image/webp", "application/pdf"]) }))
    .min(1)
    .max(8)
    .refine((fs) => fs.reduce((n, f) => n + f.data.length, 0) <= 4_200_000, "Too big"),
});

/** Read a statement you picked. Only those files go to Claude; nothing is saved here (you review, then Add). */
export async function POST(req: Request) {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) {
    const big = body.error.issues.some((i) => i.message === "Too big");
    const error = big ? "Those files are too big to send at once. Try fewer screenshots, or a PDF under 3 MB." : "Pick 1 to 8 screenshots or PDFs of the statement.";
    return NextResponse.json({ error }, { status: 400 });
  }
  try {
    const s = await readStatement(body.data.files, todayCT());
    if (!s || !s.lines.length) return NextResponse.json({ error: "Couldn't find any transactions in that. Is it a card statement?" }, { status: 422 });
    return NextResponse.json({ statement: s });
  } catch (err) {
    if (err instanceof ParseError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("statement read failed", err);
    return NextResponse.json({ error: "Couldn't read that statement. Try again." }, { status: 500 });
  }
}
