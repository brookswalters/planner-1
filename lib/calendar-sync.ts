import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { parseFeed } from "./ics";
import { addDays, ctToISO, todayCT } from "./time";

export type Feed = { id: string; user_id: string; calendar: string; url: string };

/** Only public https calendar links (webcal:// is accepted and treated as https). */
export function cleanFeedUrl(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw.trim().replace(/^webcals?:\/\//i, "https://"));
  } catch {
    return null;
  }
  const local = process.env.ALLOW_LOCAL_ICS === "1"; // local testing only
  if (u.protocol !== "https:" && !(local && u.protocol === "http:")) return null;
  const h = u.hostname.toLowerCase();
  if (!local && (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || /^[\d.]+$/.test(h) || h.includes(":"))) return null;
  return u.toString();
}

async function download(url: string): Promise<string> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15_000);
  try {
    const res = await fetch(url, { signal: ctrl.signal, redirect: "follow", headers: { accept: "text/calendar, text/plain, */*" } });
    if (!res.ok) throw new Error(`The calendar link answered ${res.status}.`);
    const body = await res.text();
    if (body.length > 8_000_000) throw new Error("That calendar is too big.");
    if (!body.includes("BEGIN:VCALENDAR")) throw new Error("That link isn't a calendar (ICS) feed.");
    return body;
  } finally {
    clearTimeout(t);
  }
}

/** Fetch one feed and replace its events (yesterday through two weeks out). */
export async function syncFeed(admin: SupabaseClient, feed: Feed): Promise<{ ok: boolean; count: number; error?: string }> {
  const today = todayCT();
  const from = new Date(ctToISO(addDays(today, -1), 0));
  const to = new Date(ctToISO(addDays(today, 15), 0));
  try {
    const url = cleanFeedUrl(feed.url);
    if (!url) throw new Error("Use the calendar's https:// (or webcal://) link.");
    const events = parseFeed(await download(url), from, to);
    await admin.from("events_cache").delete().eq("feed_id", feed.id);
    if (events.length) {
      const rows = events.map((e) => ({
        id: `${feed.id}|${e.key}`.slice(0, 500),
        user_id: feed.user_id,
        feed_id: feed.id,
        calendar: feed.calendar,
        title: e.title.slice(0, 300),
        start_at: e.start_at,
        end_at: e.end_at,
        all_day: e.all_day,
        fetched_at: new Date().toISOString(),
      }));
      // Duplicate keys (same uid + start) collapse to one.
      const unique = [...new Map(rows.map((r) => [r.id, r])).values()];
      const { error } = await admin.from("events_cache").upsert(unique, { onConflict: "id" });
      if (error) throw new Error(error.message);
    }
    await admin.from("calendar_feeds").update({ last_fetched_at: new Date().toISOString(), last_error: null, event_count: events.length }).eq("id", feed.id);
    return { ok: true, count: events.length };
  } catch (e) {
    const msg = e instanceof Error ? (e.name === "AbortError" ? "The calendar link took too long to answer." : e.message) : "Couldn't read that calendar.";
    await admin.from("calendar_feeds").update({ last_fetched_at: new Date().toISOString(), last_error: msg }).eq("id", feed.id);
    return { ok: false, count: 0, error: msg };
  }
}
