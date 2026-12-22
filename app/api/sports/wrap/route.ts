import { NextResponse } from "next/server";
import { z } from "zod";
import { sleeperWrap, type SMatchup, type SPlayer, type STx } from "@/lib/fantasy-wrap";
import { SleeperError, sleeper } from "@/lib/sleeper";
import { supabaseServer } from "@/lib/supabase/server";

export const maxDuration = 60;

// Sleeper's player list is big and changes slowly: keep one copy in memory for a day.
let playersCache: { at: number; data: Record<string, SPlayer> } | null = null;
async function players() {
  if (playersCache && Date.now() - playersCache.at < 86_400_000) return playersCache.data;
  const data = await sleeper.players();
  playersCache = { at: Date.now(), data };
  return data;
}

/**
 * A Sleeper league's season wrap-up: your top scorers, pickups that paid off, trades and bench points.
 * Reads Sleeper's public data (league id only) and saves the result to your own fantasy_wrapups row.
 */
export async function POST(req: Request) {
  const supabase = await supabaseServer();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = z.object({ league_id: z.string().uuid() }).safeParse(await req.json().catch(() => ({})));
  if (!body.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });

  // RLS: only your own league comes back.
  const { data: lg } = await supabase.from("fantasy_leagues").select("id, platform, ext_id").eq("id", body.data.league_id).maybeSingle();
  if (!lg) return NextResponse.json({ error: "League not found" }, { status: 404 });
  if (lg.platform !== "sleeper" || !lg.ext_id) return NextResponse.json({ error: "Players and trades come from Sleeper leagues only." }, { status: 400 });
  const { data: s } = await supabase.from("sports_settings").select("sleeper_user_id").maybeSingle();
  if (!s?.sleeper_user_id) return NextResponse.json({ error: "Connect Sleeper first." }, { status: 400 });

  try {
    const [rosters, users] = await Promise.all([sleeper.rosters(lg.ext_id), sleeper.users(lg.ext_id)]);
    const mine = (rosters ?? []).find((r) => r.owner_id === s.sleeper_user_id || (r.co_owners ?? []).includes(s.sleeper_user_id));
    if (!mine) return NextResponse.json({ error: "You don't have a team in that league on Sleeper." }, { status: 404 });
    const weeks = Array.from({ length: 18 }, (_, i) => i + 1);
    const [ms, tx] = await Promise.all([
      Promise.all(weeks.map((w) => sleeper.rawMatchups(lg.ext_id!, w).catch(() => null))),
      Promise.all(weeks.map((w) => sleeper.transactions(lg.ext_id!, w).catch(() => null))),
    ]);
    const byWeek = new Map<number, SMatchup[]>();
    ms.forEach((m, i) => {
      // Weeks not played yet come back with no points.
      const me = m?.find((x) => x.roster_id === mine.roster_id);
      if (m && me && (me.starters_points ?? []).some((p) => p)) byWeek.set(i + 1, m);
    });
    if (!byWeek.size) return NextResponse.json({ error: "No games played in that league yet." }, { status: 400 });
    const names: Record<number, string> = {};
    for (const r of rosters ?? []) {
      const u = (users ?? []).find((x) => x.user_id === r.owner_id);
      const n = u?.metadata?.team_name || u?.display_name;
      if (n) names[r.roster_id] = n.slice(0, 100);
    }
    const wrap = sleeperWrap(mine.roster_id, byWeek, tx.flat().filter((t): t is STx => !!t), await players(), names);
    const through = Math.max(...byWeek.keys());
    const { error } = await supabase
      .from("fantasy_wrapups")
      .upsert({ league_id: lg.id, user_id: userId, data: wrap, through_week: through, made_at: new Date().toISOString() }, { onConflict: "league_id" });
    if (error) return NextResponse.json({ error: /fantasy_wrapups/.test(error.message) ? "Run the wrap-up database update first." : error.message }, { status: 500 });
    return NextResponse.json({ wrap, through });
  } catch (err) {
    if (err instanceof SleeperError) return NextResponse.json({ error: err.message }, { status: 502 });
    console.error("wrap-up failed", err);
    return NextResponse.json({ error: "Couldn't build the wrap-up. Try again." }, { status: 500 });
  }
}
