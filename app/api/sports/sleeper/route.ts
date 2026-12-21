import { NextResponse } from "next/server";
import { z } from "zod";
import { SleeperError, sleeper } from "@/lib/sleeper";
import { sleeperTeam } from "@/lib/sports";
import { supabaseServer } from "@/lib/supabase/server";

export const maxDuration = 60;

/**
 * Connect (with a username) or re-sync Sleeper: this season's NFL leagues, your record, standings rank,
 * points and every week's matchup so far. Writes only your own rows.
 */
export async function POST(req: Request) {
  const supabase = await supabaseServer();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = z.object({ username: z.string().trim().min(1).max(60).optional(), disconnect: z.boolean().optional() }).safeParse(await req.json().catch(() => ({})));
  if (!body.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });

  if (body.data.disconnect) {
    await supabase.from("sports_settings").upsert({ user_id: userId, sleeper_username: null, sleeper_user_id: null, synced_at: null }, { onConflict: "user_id" });
    return NextResponse.json({ ok: true });
  }

  const { data: s } = await supabase.from("sports_settings").select("sleeper_username, sleeper_user_id").maybeSingle();
  const username = body.data.username ?? s?.sleeper_username;
  if (!username) return NextResponse.json({ error: "Add your Sleeper username first." }, { status: 400 });
  try {
    let sid = body.data.username ? null : (s?.sleeper_user_id ?? null);
    if (!sid) {
      const u = await sleeper.user(username);
      if (!u?.user_id) return NextResponse.json({ error: `No Sleeper user named “${username}”.` }, { status: 404 });
      sid = u.user_id;
    }
    const state = await sleeper.state();
    const season = state.league_season || state.season;
    const leagues = (await sleeper.leagues(sid, season)) ?? [];
    const week = Math.max(0, state.season_type === "regular" || state.season_type === "post" ? state.week : 0);
    let synced = 0;
    for (const lg of leagues.slice(0, 20)) {
      const [rosters, users] = await Promise.all([sleeper.rosters(lg.league_id), sleeper.users(lg.league_id)]);
      const weeks = Array.from({ length: week }, (_, i) => i + 1);
      const ms = await Promise.all(weeks.map((w) => sleeper.matchups(lg.league_id, w).catch(() => null)));
      const team = sleeperTeam(sid, rosters ?? [], users ?? [], null);
      if (!team) continue;
      const draft = lg.draft_id ? await sleeper.draft(lg.draft_id).catch(() => null) : null;
      const row = {
        user_id: userId,
        platform: "sleeper",
        ext_id: lg.league_id,
        name: lg.name.slice(0, 100),
        season: Number(lg.season),
        team_name: team.team_name?.slice(0, 100) ?? null,
        teams: team.teams,
        wins: team.wins,
        losses: team.losses,
        ties: team.ties,
        points_for: team.points_for,
        points_against: team.points_against,
        rank: team.rank,
        status: lg.status,
        draft_at: draft?.start_time ? new Date(draft.start_time).toISOString() : null,
        week: week || null,
        updated_at: new Date().toISOString(),
      };
      const { data: saved, error } = await supabase.from("fantasy_leagues").upsert(row, { onConflict: "user_id,platform,ext_id" }).select("id").single();
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      const weekRows = weeks
        .map((w, i) => ({ w, t: ms[i] ? sleeperTeam(sid!, rosters ?? [], users ?? [], ms[i]) : null }))
        .filter((x) => x.t?.week && (x.t.week.my_score || x.t.week.opp_score))
        .map((x) => ({ user_id: userId, league_id: saved.id, week: x.w, ...x.t!.week! }));
      if (weekRows.length) await supabase.from("fantasy_weeks").upsert(weekRows, { onConflict: "league_id,week" });
      synced++;
    }
    await supabase
      .from("sports_settings")
      .upsert({ user_id: userId, sleeper_username: username, sleeper_user_id: sid, synced_at: new Date().toISOString(), updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    return NextResponse.json({ leagues: synced, season: Number(season), week });
  } catch (err) {
    if (err instanceof SleeperError) return NextResponse.json({ error: err.message }, { status: err.status === 404 ? 404 : 502 });
    console.error("sleeper sync failed", err);
    return NextResponse.json({ error: "Couldn't sync Sleeper. Try again." }, { status: 500 });
  }
}
