// Letterboxd RSS sync: reads a member's public diary feed and updates their watch list.
// Runs for the signed-in user ("Sync now") and daily for everyone from the rollover cron. Server-only.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { LETTERBOXD_USER, parseLetterboxdRss, rssUpdates, type Media } from "./media";

// Tests point this at a local fake; production always reads letterboxd.com.
const BASE = process.env.LETTERBOXD_BASE || "https://letterboxd.com";
const MAX_BYTES = 2_000_000;

export async function fetchFeed(username: string): Promise<string> {
  if (!LETTERBOXD_USER.test(username)) throw new Error("That isn't a Letterboxd username.");
  const res = await fetch(`${BASE}/${encodeURIComponent(username)}/rss/`, {
    headers: { accept: "application/rss+xml, application/xml;q=0.9, */*;q=0.1", "user-agent": "LifeHub/1.0 (personal RSS reader)" },
    signal: AbortSignal.timeout(12_000),
    redirect: "follow",
  });
  if (res.status === 404) throw new Error(`No Letterboxd member called ${username}.`);
  if (!res.ok) throw new Error(`Letterboxd answered ${res.status}.`);
  const text = await res.text();
  if (text.length > MAX_BYTES) throw new Error("The feed was too big.");
  return text;
}

/** Sync one person. `db` is either their own client (RLS) or the service role with `userId` filters. */
export async function syncLetterboxd(db: SupabaseClient, userId: string, username: string): Promise<{ added: number }> {
  let added = 0;
  let error: string | null = null;
  try {
    const entries = parseLetterboxdRss(await fetchFeed(username));
    if (entries.length) {
      const titles = [...new Set(entries.map((e) => e.title))];
      const { data: existing, error: readErr } = await db
        .from("media")
        .select("title, year, status, watched_on, letterboxd_uri, rewatch, rating, review")
        .eq("user_id", userId)
        .eq("kind", "movie")
        .in("title", titles);
      if (readErr) throw new Error(readErr.message);
      const rows = rssUpdates(
        entries,
        (existing ?? []) as Pick<Media, "title" | "year" | "status" | "watched_on" | "letterboxd_uri" | "rewatch" | "rating" | "review">[],
      );
      if (rows.length) {
        const now = new Date().toISOString();
        const { error: upErr } = await db.from("media").upsert(
          rows.map((r) => ({ ...r, user_id: userId, updated_at: now })),
          { onConflict: "user_id,kind,title,year" },
        );
        if (upErr) throw new Error(upErr.message);
        added = rows.length;
      }
    }
  } catch (e) {
    error = e instanceof Error ? e.message : "Sync failed.";
  }
  await db
    .from("media_settings")
    .update({ last_sync_at: new Date().toISOString(), last_sync_added: added, last_sync_error: error })
    .eq("user_id", userId);
  if (error) throw new Error(error);
  return { added };
}
