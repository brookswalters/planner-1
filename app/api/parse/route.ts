import { NextResponse } from "next/server";
import { z } from "zod";
import { parseBrainDump, ParseError } from "@/lib/claude";
import { parseContext } from "@/lib/parse-context";
import { areaLearner, quickParse } from "@/lib/quick-parse";
import { todayCT } from "@/lib/time";
import { supabaseServer } from "@/lib/supabase/server";

export const maxDuration = 60;

const Body = z.object({ text: z.string().trim().min(1).max(8000), claude: z.boolean().optional() });

export async function POST(req: Request) {
  const supabase = await supabaseServer();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Type something first." }, { status: 400 });

  // A plain list is split up here, without Claude (saves API use). "Ask Claude instead" sends claude: true.
  if (!body.data.claude) {
    // Your recent tasks teach it which area words like a project name belong to (stays on the server).
    const [{ data: past }, { data: projects }] = await Promise.all([
      supabase.from("tasks").select("title, area").order("created_at", { ascending: false }).limit(800),
      supabase.from("ba_projects").select("name").eq("active", true),
    ]);
    const learned = areaLearner((past ?? []) as Parameters<typeof areaLearner>[0]);
    const quick = quickParse(body.data.text, todayCT(), learned, (projects ?? []).map((p) => p.name as string));
    if (quick) return NextResponse.json({ tasks: quick, memories: [], quick: true });
  }

  try {
    const { tasks, memories } = await parseBrainDump({ ...(await parseContext(supabase)), text: body.data.text });
    return NextResponse.json({ tasks, memories });
  } catch (err) {
    if (err instanceof ParseError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("parse failed", err);
    return NextResponse.json({ error: "Parsing failed. Try again." }, { status: 500 });
  }
}
