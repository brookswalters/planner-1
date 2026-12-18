import { NextResponse } from "next/server";
import { z } from "zod";
import { parseBrainDump, ParseError } from "@/lib/claude";
import { parseContext } from "@/lib/parse-context";
import { supabaseServer } from "@/lib/supabase/server";

export const maxDuration = 60;

// A new Pencil page (PNG, base64), an earlier page to read again, or a photo of a whiteboard or paper (JPEG, not kept).
const Body = z.union([
  z.object({ image: z.string().min(100).max(6_000_000) }),
  z.object({ page_id: z.string().uuid() }),
  z.object({ photo: z.string().min(100).max(6_000_000) }),
]);

/**
 * Read an Apple Pencil page. A new page is saved first (private `pencil` bucket + pencil_pages), so the
 * original can be shown next to its tasks; then Claude reads it into the same review tray as the brain dump.
 */
export async function POST(req: Request) {
  const supabase = await supabaseServer();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "That page didn't come through. Try again." }, { status: 400 });

  // A whiteboard or paper photo: read it and let it go (nothing is stored).
  if ("photo" in body.data) {
    const bytes = Buffer.from(body.data.photo, "base64");
    if (bytes.subarray(0, 3).toString("hex") !== "ffd8ff") return NextResponse.json({ error: "That photo didn't come through. Try again." }, { status: 400 });
    try {
      const ctx = await parseContext(supabase, { allOpen: true });
      const { tasks, memories, groceries, erase } = await parseBrainDump({ ...ctx, text: "", image: { data: body.data.photo, mediaType: "image/jpeg" }, photo: true });
      const { count } = await supabase.from("tasks").select("id", { count: "exact", head: true }).in("status", ["todo", "doing"]).ilike("title", "%grocer%");
      return NextResponse.json({ tasks, memories, groceries, erase, groceryTask: !count });
    } catch (err) {
      if (err instanceof ParseError) return NextResponse.json({ error: err.message }, { status: err.status });
      console.error("photo read failed", err);
      return NextResponse.json({ error: "Couldn't read that photo. Try again." }, { status: 500 });
    }
  }

  let pageId: string;
  let data: string;
  if ("image" in body.data) {
    data = body.data.image;
    const bytes = Buffer.from(data, "base64");
    if (bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") {
      return NextResponse.json({ error: "That page didn't come through. Try again." }, { status: 400 });
    }
    pageId = crypto.randomUUID();
    const path = `${userId}/${pageId}.png`;
    const up = await supabase.storage.from("pencil").upload(path, bytes, { contentType: "image/png" });
    if (up.error) return NextResponse.json({ error: `Couldn't save the page: ${up.error.message}` }, { status: 500 });
    const ins = await supabase.from("pencil_pages").insert({ id: pageId, user_id: userId, path });
    if (ins.error) {
      await supabase.storage.from("pencil").remove([path]);
      return NextResponse.json({ error: `Couldn't save the page: ${ins.error.message}` }, { status: 500 });
    }
  } else {
    pageId = body.data.page_id;
    const { data: page } = await supabase.from("pencil_pages").select("path").eq("id", pageId).maybeSingle();
    if (!page) return NextResponse.json({ error: "That page is gone." }, { status: 404 });
    const file = await supabase.storage.from("pencil").download(page.path);
    if (file.error || !file.data) return NextResponse.json({ error: "Couldn't open that page." }, { status: 500 });
    data = Buffer.from(await file.data.arrayBuffer()).toString("base64");
  }

  try {
    const { tasks, memories, groceries } = await parseBrainDump({ ...(await parseContext(supabase)), text: "", image: { data, mediaType: "image/png" } });
    // Offer a "Get groceries" task with them unless one is already open.
    const { count } = await supabase
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .in("status", ["todo", "doing"])
      .ilike("title", "%grocer%");
    return NextResponse.json({ page_id: pageId, tasks, memories, groceries, groceryTask: !count });
  } catch (err) {
    // The page stays saved, so it can be read again from the history.
    if (err instanceof ParseError) return NextResponse.json({ error: err.message, page_id: pageId }, { status: err.status });
    console.error("parse-image failed", err);
    return NextResponse.json({ error: "Couldn't read that page. Try again.", page_id: pageId }, { status: 500 });
  }
}
