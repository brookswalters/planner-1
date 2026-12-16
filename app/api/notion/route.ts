import { NextResponse } from "next/server";
import { describeDataSource, findDataSources, notionClient, notionConfigured, notionError, syncNotion } from "@/lib/notion-server";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";

export const maxDuration = 60;

async function me() {
  const supabase = await supabaseServer();
  const { data: claims } = await supabase.auth.getClaims();
  return { supabase, uid: (claims?.claims?.sub as string | undefined) ?? null };
}

/** Status for Settings; with ?sources=1, the Notion databases the integration can see. */
export async function GET(req: Request) {
  const { supabase, uid } = await me();
  if (!uid) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const configured = notionConfigured();
  const { data: settings } = await supabase.from("notion_settings").select("*").maybeSingle();
  const { count } = await supabaseAdmin()
    .from("notion_settings")
    .select("user_id", { count: "exact", head: true })
    .eq("enabled", true)
    .neq("user_id", uid);
  const body: Record<string, unknown> = { configured, settings: settings ?? null, takenByOther: (count ?? 0) > 0 };
  if (configured && settings?.enabled && settings.data_source_id) {
    // Whether projects sync too: "Projects [UT]" when its database is connected, "share" when it isn't yet.
    try {
      const ds = await describeDataSource(notionClient(), settings.data_source_id);
      body.projects = ds.projects ? ds.projects.name : ds.projectsNotShared ? "share" : null;
    } catch {
      body.projects = null;
    }
  }
  if (configured && new URL(req.url).searchParams.get("sources")) {
    try {
      body.sources = await findDataSources();
    } catch (err) {
      body.error = notionError(err);
    }
  }
  return NextResponse.json(body);
}

/** { action: "enable", data_source_id } | { action: "disable" } | { action: "sync" } */
export async function POST(req: Request) {
  const { uid } = await me();
  if (!uid) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!notionConfigured()) return NextResponse.json({ error: "Add NOTION_TOKEN in Vercel first." }, { status: 400 });
  const body = (await req.json().catch(() => ({}))) as { action?: string; data_source_id?: string };
  const admin = supabaseAdmin();

  if (body.action === "enable") {
    if (!body.data_source_id) return NextResponse.json({ error: "Pick a Notion database." }, { status: 400 });
    let ds;
    try {
      ds = await describeDataSource(notionClient(), body.data_source_id);
    } catch (err) {
      return NextResponse.json({ error: notionError(err) }, { status: 502 });
    }
    if (ds.missing.length) return NextResponse.json({ error: `That database is missing ${ds.missing.join(", ")}.` }, { status: 400 });
    const { data: prev } = await admin.from("notion_settings").select("data_source_id").eq("user_id", uid).maybeSingle();
    const switched = prev?.data_source_id && prev.data_source_id !== ds.id;
    if (switched) {
      // Another database: links to the old one don't carry over.
      await admin
        .from("tasks")
        .update({ notion_page_id: null, notion_synced_at: null })
        .eq("user_id", uid)
        .not("notion_page_id", "is", null);
      await admin.from("notion_trash").delete().eq("user_id", uid);
    }
    const { error } = await admin.from("notion_settings").upsert(
      {
        user_id: uid,
        enabled: true,
        data_source_id: ds.id,
        data_source_name: ds.name,
        last_error: null,
        last_error_at: null,
        ...(switched ? { last_pull_at: null, last_full_pull_at: null } : {}),
      },
      { onConflict: "user_id" },
    );
    if (error) {
      const taken = /notion_settings_one_person|duplicate key/.test(error.message);
      return NextResponse.json(
        { error: taken ? "Notion sync is already on for another account." : error.message },
        { status: taken ? 409 : 500 },
      );
    }
    return NextResponse.json(await syncNotion(admin, { userId: uid, forcePull: true, forceFull: true }));
  }
  if (body.action === "disable") {
    await admin.from("notion_settings").update({ enabled: false, sync_started_at: null }).eq("user_id", uid);
    return NextResponse.json({ ok: true });
  }
  if (body.action === "sync") return NextResponse.json(await syncNotion(admin, { userId: uid, forcePull: true }));
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
