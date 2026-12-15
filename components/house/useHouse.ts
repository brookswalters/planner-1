"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useData } from "@/components/DataProvider";
import { STAGES, STARTER_STEPS, type HouseSettings, type Listing, type PricePoint, type Step } from "@/lib/house";
import { supabaseBrowser } from "@/lib/supabase/client";

export type Goal = { id: string; name: string; target: number | null; saved: number };

type Data = {
  loaded: boolean;
  missingSql: boolean;
  settings: HouseSettings | null;
  steps: Step[];
  listings: Listing[];
  prices: PricePoint[];
  goals: Goal[];
};
const EMPTY: Data = { loaded: false, missingSql: false, settings: null, steps: [], listings: [], prices: [], goals: [] };
const n = (v: unknown) => (v == null ? null : Number(v));

export function useHouse() {
  const [supabase] = useState(supabaseBrowser);
  const { userId, today, refresh } = useData();
  const [data, setData] = useState<Data>(EMPTY);
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (!userId) return;
    const k = ++seq.current;
    const [sR, stR, lR, pR, gR] = await Promise.all([
      supabase.from("house_settings").select("*").maybeSingle(),
      supabase.from("house_steps").select("*").order("sort").order("created_at"),
      supabase.from("house_listings").select("*").order("created_at", { ascending: false }).limit(300),
      supabase.from("house_prices").select("listing_id, price, seen_on").order("seen_on").limit(3000),
      supabase.from("money_goals").select("id, name, target, saved, kind").eq("kind", "save").order("created_at"),
    ]);
    if (k !== seq.current) return;
    if (sR.error) {
      setData({ ...EMPTY, loaded: true, missingSql: /house_settings|schema cache|does not exist/i.test(sR.error.message) });
      return;
    }
    const s = sR.data as HouseSettings | null;
    setData({
      loaded: true,
      missingSql: false,
      settings: s
        ? {
            ...s,
            max_price: n(s.max_price),
            max_monthly: n(s.max_monthly),
            down_payment: n(s.down_payment),
            saved: n(s.saved),
            rate: Number(s.rate),
            tax_rate: Number(s.tax_rate),
            insurance_month: Number(s.insurance_month),
            pmi_rate: Number(s.pmi_rate),
            closing_pct: Number(s.closing_pct),
          }
        : null,
      steps: (stR.data ?? []) as Step[],
      listings: ((lR.data ?? []) as Listing[]).map((l) => ({
        ...l,
        price: n(l.price),
        beds: n(l.beds),
        baths: n(l.baths),
        hoa_month: n(l.hoa_month),
        tax_year: n(l.tax_year),
      })),
      prices: ((pR.data ?? []) as PricePoint[]).map((p) => ({ ...p, price: Number(p.price) })),
      goals: ((gR.data ?? []) as Goal[]).map((g) => ({ ...g, target: n(g.target), saved: Number(g.saved ?? 0) })),
    });
  }, [supabase, userId]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  /** First visit: settings plus the starter checklist. */
  const setup = useCallback(
    async (init: { max_price: number | null; down_payment: number | null }) => {
      if (!userId) return "Not signed in";
      const { error } = await supabase
        .from("house_settings")
        .upsert({ user_id: userId, ...init, set_up_at: new Date().toISOString() }, { onConflict: "user_id" });
      if (error) return error.message;
      const { count } = await supabase.from("house_steps").select("id", { count: "exact", head: true });
      if (!count) {
        const rows = STAGES.flatMap((st) => STARTER_STEPS[st.id].map((title, i) => ({ user_id: userId, stage: st.id, title, sort: i })));
        const r = await supabase.from("house_steps").insert(rows);
        if (r.error) return r.error.message;
      }
      await load();
      return null;
    },
    [supabase, userId, load],
  );

  /** A step got a date (or was checked off): make any due tasks, then refresh Today and this page. */
  const sync = useCallback(async () => {
    await supabase.rpc("house_tasks", { p_today: today });
    await Promise.all([refresh(), load()]);
  }, [supabase, today, refresh, load]);

  return { ...data, reload: load, setup, sync, supabase, userId, today };
}
export type HouseApi = ReturnType<typeof useHouse>;
