"use client";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import type { Car, CarItem } from "@/lib/car";
import type { PetMed } from "@/lib/hank";
import type { Recurring } from "@/lib/money";
import { radarItems, type RadarItem } from "@/lib/radar";
import type { PetShot } from "@/lib/pet-shots";
import type { Trip } from "@/lib/renewals";
import { supabaseBrowser } from "@/lib/supabase/client";

/** The radar's rows, loaded in the browser from your own tables (owner-only by RLS). */
export function useRadar(days?: number) {
  const { userId, today, tasksVersion } = useData();
  const [items, setItems] = useState<RadarItem[] | null>(null);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    const sb = supabaseBrowser();
    Promise.all([
      sb.from("money_recurring").select("*").eq("active", true),
      sb.from("cars").select("*").eq("active", true),
      sb.from("car_items").select("*"),
      sb.from("health_meds").select("id, name, every_days, doses_left, refill_at, active").eq("active", true),
      sb.from("pet_meds").select("*").eq("active", true),
      sb.from("pets").select("id, name"),
      sb.from("documents").select("id, kind, title, expires_on, remind_days").not("expires_on", "is", null),
      sb.from("trips").select("id, destination, start_on, end_on").gte("start_on", today),
      sb.from("pet_shots").select("*"),
    ]).then(([r, c, ci, m, pm, p, d, t, ps]) => {
      if (!live) return;
      setItems(
        radarItems(
          {
            recurring: ((r.data ?? []) as Recurring[]).map((x) => ({ ...x, amount: Number(x.amount) })),
            cars: (c.data ?? []) as Car[],
            carItems: (ci.data ?? []) as CarItem[],
            meds: (m.data ?? []) as Parameters<typeof radarItems>[0]["meds"],
            petMeds: (pm.data ?? []) as PetMed[],
            pets: (p.data ?? []) as { id: string; name: string }[],
            docs: (d.data ?? []) as Parameters<typeof radarItems>[0]["docs"],
            trips: (t.data ?? []) as Trip[],
            petShots: ps.error ? [] : ((ps.data ?? []) as PetShot[]),
          },
          today,
          days,
        ),
      );
    });
    return () => {
      live = false;
    };
  }, [userId, today, tasksVersion, days]);
  return items;
}
