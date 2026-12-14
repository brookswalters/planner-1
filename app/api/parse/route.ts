import { NextResponse } from "next/server";
import { z } from "zod";
import { parseBrainDump, ParseError } from "@/lib/claude";
import { parseContext } from "@/lib/parse-context";
import { supabaseServer } from "@/lib/supabase/server";

export const maxDuration = 60;

const Body = z.object({ text: z.string().trim().min(1).max(8000) });

export async function POST(req: Request) {
  const supabase = await supabaseServer();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Type something first." }, { status: 400 });

  try {
    const { tasks, memories } = await parseBrainDump({ ...(await parseContext(supabase)), text: body.data.text });
    return NextResponse.json({ tasks, memories });
  } catch (err) {
    if (err instanceof ParseError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("parse failed", err);
    return NextResponse.json({ error: "Parsing failed. Try again." }, { status: 500 });
  }
}
