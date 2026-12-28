import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

export const maxDuration = 20;

/**
 * Your own college basketball model's feed (games, lines, closes, money) for the Picks page. Server-side
 * only: the feed address and secret live in Vercel env (CBB_FEED_URL, CBB_FEED_SECRET), and only the
 * account in CBB_FEED_EMAIL gets it. Nothing from Life Hub is sent to the model.
 */
export async function GET() {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const url = process.env.CBB_FEED_URL?.trim();
  const secret = process.env.CBB_FEED_SECRET?.trim();
  const email = process.env.CBB_FEED_EMAIL?.trim().toLowerCase();
  const mine = typeof data.claims.email === "string" ? data.claims.email.toLowerCase() : "";
  if (!url || !secret || !email || mine !== email) return NextResponse.json({ configured: false });
  try {
    const r = await fetch(url, { headers: { authorization: `Bearer ${secret}` }, cache: "no-store", signal: AbortSignal.timeout(15_000) });
    if (!r.ok) return NextResponse.json({ configured: true, error: r.status === 401 ? "Your model didn't accept the feed secret. Check CBB_FEED_SECRET matches on both." : `Couldn't reach your model (HTTP ${r.status}).` }, { status: 502 });
    const body = (await r.json()) as { games?: unknown[]; at?: string };
    return NextResponse.json({ configured: true, games: Array.isArray(body.games) ? body.games : [], at: body.at ?? null }, { headers: { "cache-control": "private, max-age=60" } });
  } catch (err) {
    console.error("cbb feed failed", (err as Error).name);
    return NextResponse.json({ configured: true, error: "Couldn't reach your model right now." }, { status: 502 });
  }
}
