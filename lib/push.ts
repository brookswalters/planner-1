import "server-only";
import * as webpush from "web-push";
import type { SupabaseClient } from "@supabase/supabase-js";
import { clampCap } from "./notify-rules";
import { todayCT } from "./time";

export type PushPayload = { title: string; body: string; url?: string; tag?: string };

let configured = false;
export function pushConfigured() {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return false;
  if (!configured) {
    const subject =
      process.env.VAPID_SUBJECT ||
      (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "https://localhost");
    webpush.setVapidDetails(subject, pub, priv);
    configured = true;
  }
  return true;
}

type Sub = { id: string; endpoint: string; p256dh: string; auth: string };

/** Send to every device a person has. Dead subscriptions (404/410) are removed. Returns devices reached. */
export async function sendToUser(admin: SupabaseClient, userId: string, payload: PushPayload): Promise<number> {
  if (!pushConfigured()) return 0;
  const { data: subs } = await admin.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("user_id", userId);
  let sent = 0;
  for (const s of (subs ?? []) as Sub[]) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), {
        TTL: 60 * 60,
        urgency: "normal",
      });
      sent++;
    } catch (err) {
      const code = (err as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await admin.from("push_subscriptions").delete().eq("id", s.id);
      else console.error("push failed", code ?? err);
    }
  }
  return sent;
}

/**
 * Reserve one of today's pushes for this person (their daily cap, 1–4 per Chicago day).
 * Returns false when today's budget is used up.
 */
export async function takePushSlot(admin: SupabaseClient, userId: string): Promise<boolean> {
  const today = todayCT();
  const { data: p } = await admin.from("profiles").select("notif_day, notif_count, daily_cap").eq("user_id", userId).maybeSingle();
  const count = p?.notif_day === today ? (p.notif_count ?? 0) : 0;
  if (count >= clampCap(p?.daily_cap)) return false;
  await admin.from("profiles").upsert({ user_id: userId, notif_day: today, notif_count: count + 1 }, { onConflict: "user_id" });
  return true;
}
