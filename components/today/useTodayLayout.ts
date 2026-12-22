"use client";
import { useCallback, useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { DEFAULT_LAYOUT, isDefault, normalize, type Layout } from "@/lib/today-layout";
import { supabaseBrowser } from "@/lib/supabase/client";

const key = (uid: string) => `lifehub:today-layout:${uid}`;

/**
 * Which Today tiles show, in what order. Read from this device first (so Today doesn't jump), then from your
 * profile, which is what keeps your phone and computer the same. Null until known.
 */
export function useTodayLayout() {
  const [supabase] = useState(supabaseBrowser);
  const { userId } = useData();
  const [layout, setLayout] = useState<Layout | null>(null);
  /** False when the profile column isn't there yet: then it's saved on this device only. */
  const [synced, setSynced] = useState(true);

  useEffect(() => {
    if (!userId) return;
    let live = true;
    const t = setTimeout(async () => {
      let local: Layout = DEFAULT_LAYOUT;
      try {
        const raw = localStorage.getItem(key(userId));
        if (raw) local = normalize(JSON.parse(raw));
      } catch {}
      if (live) setLayout(local);
      const { data, error } = await supabase.from("profiles").select("today_layout").eq("user_id", userId).maybeSingle();
      if (!live) return;
      if (error) return setSynced(false);
      const saved = data?.today_layout ? normalize(data.today_layout) : DEFAULT_LAYOUT;
      setLayout(saved);
      try {
        localStorage.setItem(key(userId), JSON.stringify(saved));
      } catch {}
    }, 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [supabase, userId]);

  const save = useCallback(
    async (l: Layout) => {
      if (!userId) return;
      setLayout(l);
      try {
        localStorage.setItem(key(userId), JSON.stringify(l));
      } catch {}
      if (!synced) return;
      const { error } = await supabase
        .from("profiles")
        .update({ today_layout: isDefault(l) ? null : l })
        .eq("user_id", userId);
      if (error) setSynced(false);
    },
    [supabase, userId, synced],
  );

  return { layout, save, synced };
}
