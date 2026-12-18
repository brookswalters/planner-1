import { NextResponse } from "next/server";
import { describeHub, HUB_COLS, meetingNote, projectNotion, saveWeekRecap, startOneOnOne, type HubKind } from "@/lib/notion-hub";
import { describeDataSource, notionClient, notionConfigured, notionError } from "@/lib/notion-server";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";

export const maxDuration = 60;

async function me() {
  const supabase = await supabaseServer();
  const { data: claims } = await supabase.auth.getClaims();
  return (claims?.claims?.sub as string | undefined) ?? null;
}
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f-]{36}$/i;

/** ?project_id=: that project's Notion page, meeting notes and documents. */
export async function GET(req: Request) {
  const uid = await me();
  if (!uid) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!notionConfigured()) return NextResponse.json({ page: null, meetings: null, docs: null });
  const id = new URL(req.url).searchParams.get("project_id") ?? "";
  if (!UUID.test(id)) return NextResponse.json({ error: "Which project?" }, { status: 400 });
  try {
    return NextResponse.json(await projectNotion(supabaseAdmin(), notionClient(), uid, id));
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error && !("code" in err) ? err.message : notionError(err) }, { status: 502 });
  }
}

/**
 * { action: "meeting-note", title, day, project_id? } -> { url } (made once per meeting and day)
 * { action: "week-recap", week, text } -> { url } (Documents database; one page per week)
 * { action: "one-on-one" } -> { url, topics }
 * { action: "hub", meetings_ds?, oneonone_ds?, docs_ds? } -> which databases hold them ("" clears one)
 */
export async function POST(req: Request) {
  const uid = await me();
  if (!uid) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!notionConfigured()) return NextResponse.json({ error: "Add NOTION_TOKEN in Vercel first." }, { status: 400 });
  const body = (await req.json().catch(() => ({}))) as Record<string, string | null | undefined>;
  const admin = supabaseAdmin();
  const notion = notionClient();
  try {
    if (body.action === "meeting-note") {
      const title = (body.title ?? "").trim();
      if (!title || !DAY.test(body.day ?? "")) return NextResponse.json({ error: "Which meeting?" }, { status: 400 });
      const project_id = body.project_id && UUID.test(body.project_id) ? body.project_id : null;
      return NextResponse.json(await meetingNote(admin, notion, uid, { title, day: body.day!, project_id }));
    }
    if (body.action === "one-on-one") return NextResponse.json(await startOneOnOne(admin, notion, uid));
    if (body.action === "week-recap") {
      const text = typeof body.text === "string" ? body.text.slice(0, 20_000) : "";
      if (!DAY.test(body.week ?? "") || !text.trim()) return NextResponse.json({ error: "Which week?" }, { status: 400 });
      return NextResponse.json(await saveWeekRecap(admin, notion, uid, { week: body.week!, text }));
    }
    if (body.action === "hub") {
      const { data: s } = await admin.from("notion_settings").select("enabled, data_source_id").eq("user_id", uid).maybeSingle();
      if (!s?.enabled || !s.data_source_id) return NextResponse.json({ error: "Turn on Notion first." }, { status: 400 });
      const projects = (await describeDataSource(notion, s.data_source_id).catch(() => null))?.projects?.id ?? null;
      const patch: Record<string, string | null> = {};
      for (const kind of Object.keys(HUB_COLS) as HubKind[]) {
        const col = HUB_COLS[kind];
        if (!(col in body)) continue;
        const id = body[col];
        if (!id) {
          patch[col] = null;
          patch[`${col}_name`] = null;
          continue;
        }
        const h = await describeHub(notion, id, projects);
        patch[col] = h.id;
        patch[`${col}_name`] = h.name.slice(0, 200);
      }
      const { error } = await admin.from("notion_settings").update(patch).eq("user_id", uid);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error && !("code" in err) ? err.message : notionError(err) }, { status: 502 });
  }
}
