"use client";
// The sections you've moved grocery items to, so the same item lands there next time.
import type { SupabaseClient } from "@supabase/supabase-js";
import { aisleOf, normName } from "./meals";

/** The section for each name: where you put it before, else the usual guess. */
export async function aislesFor(supabase: SupabaseClient, names: string[]): Promise<Map<string, string>> {
  const keys = [...new Set(names.map(normName).filter(Boolean))];
  const saved = new Map<string, string>();
  if (keys.length) {
    const { data } = await supabase.from("grocery_aisles").select("name_key, aisle").in("name_key", keys);
    for (const r of data ?? []) saved.set(r.name_key as string, r.aisle as string);
  }
  return new Map(names.map((n) => [n, saved.get(normName(n)) ?? aisleOf(n)]));
}

/** Remember that this item goes in this section. */
export async function rememberAisle(supabase: SupabaseClient, name: string, aisle: string) {
  const name_key = normName(name);
  if (!name_key) return;
  await supabase.from("grocery_aisles").upsert({ name_key, aisle, updated_at: new Date().toISOString() }, { onConflict: "user_id,name_key" });
}
