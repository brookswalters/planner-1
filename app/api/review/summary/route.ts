import { NextResponse } from "next/server";
import { z } from "zod";
import { ParseError } from "@/lib/claude";
import { MetricsSchema, withoutMoney } from "@/lib/review";
import { writeWeeklySummary } from "@/lib/review-summary";
import { supabaseServer } from "@/lib/supabase/server";

export const maxDuration = 60;

const Body = z.object({ metrics: MetricsSchema });

/** Write the week's summary from its numbers, and save it with them. */
export async function POST(req: Request) {
  const supabase = await supabaseServer();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const metrics = body.data.metrics;

  const { data: profile } = await supabase.from("profiles").select("display_name").maybeSingle();
  try {
    const out = await writeWeeklySummary(withoutMoney(metrics), profile?.display_name || "This person");
    const { error } = await supabase
      .from("weekly_reviews")
      .upsert({ user_id: userId, week_start: metrics.week_start, metrics, ...out }, { onConflict: "user_id,week_start" });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json(out);
  } catch (err) {
    if (err instanceof ParseError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("weekly summary failed", err);
    return NextResponse.json({ error: "Couldn't write the summary. Try again." }, { status: 500 });
  }
}
