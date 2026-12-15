import { NextResponse } from "next/server";
import { notionConfigured, syncNotion } from "@/lib/notion-server";
import { supabaseAdmin } from "@/lib/supabase/server";

export const maxDuration = 60;

// Every minute (vercel.json): push changed Work tasks to Notion; pull from Notion every 15 minutes.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!notionConfigured()) return NextResponse.json({ skipped: "NOTION_TOKEN not set" });
  return NextResponse.json(await syncNotion(supabaseAdmin()));
}
