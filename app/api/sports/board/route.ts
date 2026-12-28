import { NextResponse } from "next/server";
import { BOARD_SPORTS, ESPN_PATHS, MODEL_PRO, espnDates, fromCbbFeed, fromProFeed, parseEspn, type Board, type BoardGame } from "@/lib/board";
import type { FeedGame } from "@/lib/cbb-link";
import { supabaseServer } from "@/lib/supabase/server";
import { todayCT } from "@/lib/time";

export const maxDuration = 30;

/**
 * Upcoming games to pick from on Picks. Your own model's feed for college basketball, NBA, NFL and NHL when
 * it's set up for your account (CBB_FEED_*), else ESPN's public scoreboard. Nothing about you is sent:
 * ESPN gets only the sport and dates; your model gets its secret.
 */
export async function GET(req: Request) {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const q = new URL(req.url).searchParams;
  const sport = q.get("sport") ?? "";
  if (!BOARD_SPORTS.includes(sport)) return NextResponse.json({ error: "No board for that sport." }, { status: 400 });
  const book = q.get("book")?.slice(0, 40) ?? null;

  const url = process.env.CBB_FEED_URL?.trim();
  const secret = process.env.CBB_FEED_SECRET?.trim();
  const email = process.env.CBB_FEED_EMAIL?.trim().toLowerCase();
  const mine = typeof data.claims.email === "string" ? data.claims.email.toLowerCase() : "";
  const model = !!url && !!secret && !!email && mine === email;
  const headers = { "cache-control": "private, max-age=60" };

  if (model && (sport === "College basketball" || MODEL_PRO[sport])) {
    try {
      const u = new URL(url!);
      if (MODEL_PRO[sport]) u.searchParams.set("pro", MODEL_PRO[sport]);
      const r = await fetch(u, { headers: { authorization: `Bearer ${secret}` }, cache: "no-store", signal: AbortSignal.timeout(20_000) });
      if (r.ok) {
        const body = (await r.json()) as { games?: unknown[]; book?: string; at?: string };
        const raw = Array.isArray(body.games) ? body.games : [];
        const games = sport === "College basketball" ? fromCbbFeed(raw as FeedGame[], book) : fromProFeed(raw as Parameters<typeof fromProFeed>[0], sport);
        if (games.length) return NextResponse.json({ games, source: "model", book: body.book ?? null, at: body.at ?? null } satisfies Board, { headers });
      }
    } catch (err) {
      console.error("board: model feed failed", (err as Error).name);
    }
  }

  // ESPN's public scoreboard: schedule and its main line where it has one.
  const base = process.env.ESPN_BASE?.trim() || "https://site.api.espn.com";
  const dates = espnDates(todayCT());
  const games: BoardGame[] = [];
  let failed = 0;
  await Promise.all(
    ESPN_PATHS[sport].map(async (path) => {
      try {
        const extra = sport === "College basketball" ? "&groups=50" : sport === "College football" ? "&groups=80" : "";
        const r = await fetch(`${base}/apis/site/v2/sports/${path}/scoreboard?dates=${dates}&limit=300${extra}`, { next: { revalidate: 120 }, signal: AbortSignal.timeout(12_000) });
        if (!r.ok) throw new Error(String(r.status));
        games.push(...parseEspn(await r.json(), sport));
      } catch {
        failed++;
      }
    }),
  );
  if (failed === ESPN_PATHS[sport].length) return NextResponse.json({ error: "Couldn't load games right now. You can still type the pick." }, { status: 502 });
  games.sort((a, b) => (a.start ?? "").localeCompare(b.start ?? ""));
  return NextResponse.json({ games, source: "espn", book: null, at: new Date().toISOString() } satisfies Board, { headers });
}
