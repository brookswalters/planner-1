"use client";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { supabaseBrowser } from "@/lib/supabase/client";

export type Hub = {
  enabled: boolean;
  meetings_ds: string | null;
  meetings_ds_name: string | null;
  oneonone_ds: string | null;
  oneonone_ds_name: string | null;
  docs_ds: string | null;
  docs_ds_name: string | null;
};

/** Which of your Notion work databases are connected (null while loading or when Notion is off). */
export function useNotionHub() {
  const { userId } = useData();
  const [hub, setHub] = useState<Hub | null>(null);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    supabaseBrowser()
      .from("notion_settings")
      .select("enabled, meetings_ds, meetings_ds_name, oneonone_ds, oneonone_ds_name, docs_ds, docs_ds_name")
      .maybeSingle()
      .then(({ data }) => live && setHub(data?.enabled ? (data as Hub) : null));
    return () => {
      live = false;
    };
  }, [userId]);
  return hub;
}

/**
 * Ask the server for a Notion page and open it. The tab opens right away (Safari only allows that straight from
 * a tap) and goes to the page once it's ready.
 */
export async function openNotion(body: Record<string, unknown>): Promise<{ url?: string; error?: string; topics?: number; carried?: number }> {
  const tab = window.open("", "_blank");
  const r = await fetch("/api/notion/work", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({ error: "Something went wrong." }))) as { url?: string; error?: string; topics?: number; carried?: number };
  if (!r.ok || !j.url) {
    tab?.close();
    return { error: j.error ?? "Something went wrong." };
  }
  if (tab) tab.location.href = j.url;
  return j;
}
