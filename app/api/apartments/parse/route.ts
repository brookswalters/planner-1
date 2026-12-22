import { NextResponse } from "next/server";
import { z } from "zod";
import { ParseError } from "@/lib/claude";
import { readRental } from "@/lib/apartments-server";
import { supabaseServer } from "@/lib/supabase/server";

export const maxDuration = 60;

const Body = z.object({ text: z.string().trim().min(20).max(20_000) });

/** Fill the Add apartment form from a pasted listing (not saved: the page shows it for a check first). */
export async function POST(req: Request) {
  const supabase = await supabaseServer();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Paste the listing's details (address, rent, beds…)." }, { status: 400 });
  try {
    return NextResponse.json(await readRental(body.data.text));
  } catch (err) {
    if (err instanceof ParseError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("rental read failed", err);
    return NextResponse.json({ error: "Couldn't read that listing. Try again." }, { status: 500 });
  }
}
