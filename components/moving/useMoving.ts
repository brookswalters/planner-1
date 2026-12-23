"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useData } from "@/components/DataProvider";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { AptListing } from "@/lib/apartments";
import { currentMove, type Move, type MoveItem } from "@/lib/moving";

type Data = {
  loaded: boolean;
  ready: boolean;
  paired: boolean;
  partner: string | null;
  partnerId: string | null;
  move: Move | null;
  items: MoveItem[];
  listings: AptListing[];
};
const EMPTY: Data = { loaded: false, ready: true, paired: false, partner: null, partnerId: null, move: null, items: [], listings: [] };

/** The current move, shared with your person when you're paired in Us. Live: their changes show up. */
export function useMoving() {
  const [supabase] = useState(supabaseBrowser);
  const { userId, today } = useData();
  const [data, setData] = useState<Data>(EMPTY);
  const seq = useRef(0);
  const joined = useRef(false);

  const load = useCallback(async () => {
    if (!userId) return;
    const n = ++seq.current;
    const { data: c } = await supabase.from("couples").select("a, b").maybeSingle();
    const couple = c as { a: string; b: string | null } | null;
    const paired = !!couple?.b;
    if (paired && !joined.current) {
      joined.current = true;
      await supabase.rpc("apt_join_pair");
    }
    const [mR, lR, pR] = await Promise.all([
      supabase.from("moves").select("*").order("move_on"),
      supabase.from("apt_listings").select("*").order("updated_at", { ascending: false }),
      paired ? supabase.rpc("us_partner_name") : Promise.resolve({ data: null }),
    ]);
    if (n !== seq.current) return;
    if (mR.error && /moves/.test(mR.error.message)) return setData({ ...EMPTY, loaded: true, ready: false });
    const move = currentMove((mR.data ?? []) as Move[]);
    const iR = move ? await supabase.from("move_items").select("*").eq("move_id", move.id).order("sort").order("created_at") : { data: [] };
    if (n !== seq.current) return;
    setData({
      loaded: true,
      ready: true,
      paired,
      partner: paired ? ((pR.data as string) ?? "Your person") : null,
      partnerId: paired ? (couple!.a === userId ? couple!.b : couple!.a) : null,
      move,
      items: (iR.data ?? []) as MoveItem[],
      listings: (lR.data ?? []) as AptListing[],
    });
  }, [supabase, userId]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  useEffect(() => {
    if (!userId) return;
    const ch = supabase
      .channel(`moving-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "move_items" }, () => void load())
      .on("postgres_changes", { event: "*", schema: "public", table: "moves" }, () => void load())
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [supabase, userId, load]);

  const run = useCallback(
    async (fn: (sb: typeof supabase) => PromiseLike<{ error: { message: string } | null }>) => {
      const { error } = await fn(supabase);
      await load();
      return error?.message ?? null;
    },
    [supabase, load],
  );

  /** Change an item on screen right away, then save it (reloads either way). */
  const patch = useCallback(
    async (id: string, change: Partial<MoveItem>) => {
      setData((d) => ({ ...d, items: d.items.map((i) => (i.id === id ? { ...i, ...change } : i)) }));
      return run((sb) => sb.from("move_items").update(change).eq("id", id));
    },
    [run],
  );

  return { ...data, userId: userId ?? "", today, supabase, load, run, patch };
}
export type MovingApi = ReturnType<typeof useMoving>;
