import type { SupabaseClient } from "@supabase/supabase-js";
import type { Doc } from "@/lib/documents";
import { nextExpiry } from "@/lib/renewals";

/** Mark a repeating document renewed: roll its date forward one period. Returns what to restore for Undo. */
export async function renewDoc(sb: SupabaseClient, d: Pick<Doc, "id" | "expires_on" | "renew_months" | "renewed_on">, today: string) {
  if (!d.expires_on || !d.renew_months) return null;
  const before = { expires_on: d.expires_on, renewed_on: d.renewed_on ?? null };
  const after = { expires_on: nextExpiry(d.expires_on, d.renew_months, today), renewed_on: today };
  const { error } = await sb.from("documents").update(after).eq("id", d.id);
  if (error) throw new Error(error.message);
  return { before, after };
}

export async function undoRenew(sb: SupabaseClient, id: string, before: { expires_on: string; renewed_on: string | null }) {
  await sb.from("documents").update(before).eq("id", id);
}
