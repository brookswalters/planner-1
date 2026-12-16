"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useData } from "@/components/DataProvider";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Couple, UsDate, UsItem } from "@/lib/us";

type Data = { loaded: boolean; ready: boolean; couple: Couple | null; partner: string | null; items: UsItem[]; dates: UsDate[] };
const EMPTY: Data = { loaded: false, ready: true, couple: null, partner: null, items: [], dates: [] };

/** Us: the pair (or a pending invite) and what's shared. Live: the other person's changes show up. */
export function useUs() {
  const [supabase] = useState(supabaseBrowser);
  const { userId, today, refresh } = useData();
  const [data, setData] = useState<Data>(EMPTY);
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (!userId) return;
    const n = ++seq.current;
    const { data: c, error } = await supabase.from("couples").select("id, a, b, invite_code").maybeSingle();
    if (n !== seq.current) return;
    if (error && /couples/.test(error.message)) return setData({ ...EMPTY, loaded: true, ready: false });
    const couple = (c as Couple) ?? null;
    if (!couple?.b) return setData({ ...EMPTY, loaded: true, couple });
    const [iR, dR, pR] = await Promise.all([
      supabase.from("us_items").select("*").order("created_at"),
      supabase.from("us_dates").select("id, title, on_date, yearly").order("on_date"),
      supabase.rpc("us_partner_name"),
    ]);
    if (n !== seq.current) return;
    setData({ loaded: true, ready: true, couple, partner: (pR.data as string) ?? "Your person", items: (iR.data ?? []) as UsItem[], dates: (dR.data ?? []) as UsDate[] });
  }, [supabase, userId]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const paired = !!data.couple?.b;
  useEffect(() => {
    if (!paired || !data.couple) return;
    const ch = supabase
      .channel(`us-${data.couple.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "us_items", filter: `couple_id=eq.${data.couple.id}` }, () => void load())
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [supabase, paired, data.couple, load]);

  return { ...data, paired, userId, today, supabase, load, refresh, setData };
}
export type UsApi = ReturnType<typeof useUs>;
