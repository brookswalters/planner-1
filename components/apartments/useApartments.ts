"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useData } from "@/components/DataProvider";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { AptListing, AptSettings, AptTake } from "@/lib/apartments";

type Data = {
  loaded: boolean;
  ready: boolean;
  paired: boolean;
  partner: string | null;
  listings: AptListing[];
  takes: AptTake[];
  settings: AptSettings | null;
};
const EMPTY: Data = { loaded: false, ready: true, paired: false, partner: null, listings: [], takes: [], settings: null };

/**
 * Apartment search, shared with your person when you're paired in Us (otherwise yours alone).
 * Live: their changes show up without a reload.
 */
export function useApartments() {
  const [supabase] = useState(supabaseBrowser);
  const { userId, today } = useData();
  const [data, setData] = useState<Data>(EMPTY);
  const seq = useRef(0);
  const joined = useRef(false);

  const load = useCallback(async () => {
    if (!userId) return;
    const n = ++seq.current;
    const { data: c } = await supabase.from("couples").select("id, b").maybeSingle();
    const paired = !!(c as { b: string | null } | null)?.b;
    // Saved alone before pairing: bring it into the shared search once.
    if (paired && !joined.current) {
      joined.current = true;
      await supabase.rpc("apt_join_pair");
    }
    const [lR, tR, sR, pR] = await Promise.all([
      supabase.from("apt_listings").select("*").order("created_at", { ascending: false }),
      supabase.from("apt_takes").select("*").order("created_at"),
      supabase.from("apt_settings").select("*").maybeSingle(),
      paired ? supabase.rpc("us_partner_name") : Promise.resolve({ data: null }),
    ]);
    if (n !== seq.current) return;
    if (lR.error && /apt_listings/.test(lR.error.message)) return setData({ ...EMPTY, loaded: true, ready: false });
    setData({
      loaded: true,
      ready: true,
      paired,
      partner: paired ? ((pR.data as string) ?? "Your person") : null,
      listings: (lR.data ?? []) as AptListing[],
      takes: (tR.data ?? []) as AptTake[],
      settings: (sR.data as AptSettings) ?? null,
    });
  }, [supabase, userId]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  useEffect(() => {
    if (!userId) return;
    const ch = supabase
      .channel(`apts-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "apt_listings" }, () => void load())
      .on("postgres_changes", { event: "*", schema: "public", table: "apt_takes" }, () => void load())
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [supabase, userId, load]);

  /** Run a write, then reload; returns an error message or null. */
  const run = useCallback(
    async (fn: (sb: typeof supabase) => PromiseLike<{ error: { message: string } | null }>) => {
      const { error } = await fn(supabase);
      await load();
      return error?.message ?? null;
    },
    [supabase, load],
  );

  return { ...data, userId: userId ?? "", today, supabase, load, run };
}
export type AptApi = ReturnType<typeof useApartments>;
