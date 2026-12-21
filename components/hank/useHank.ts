"use client";
import { saveLatest } from "@/components/saveLatest";
import { useCallback, useEffect, useRef, useState } from "react";
import { useData } from "@/components/DataProvider";
import { supabaseBrowser } from "@/lib/supabase/client";
import { NOT_SPENDING } from "@/lib/money";
import {
  STARTER_CHECKLIST,
  STARTER_MEDS,
  type CareItem,
  type Pet,
  type PetMed,
  type Species,
  type VetVisit,
  type Weight,
} from "@/lib/hank";
import type { PetShot } from "@/lib/pet-shots";

export type HankData = {
  loaded: boolean;
  /** Every pet (for the switcher); `pet` is the one shown. */
  pets: Pet[];
  pet: Pet | null;
  items: CareItem[];
  checked: Set<string>; // item ids done today
  meds: PetMed[];
  visits: VetVisit[];
  weights: Weight[];
  /** Money is set up (page only): vet costs can go there. */
  moneyOn: boolean;
  /** Spending categories already used in Money, for the vet category picker. */
  categories: string[];
  /** Vaccines & checkups for this pet (page only). */
  shots: PetShot[];
  /** False until the pet vaccines SQL update has run. */
  shotsReady: boolean;
};

const EMPTY: HankData = {
  loaded: false,
  pets: [],
  pet: null,
  items: [],
  checked: new Set(),
  meds: [],
  visits: [],
  weights: [],
  moneyOn: false,
  categories: [],
  shots: [],
  shotsReady: true,
};

/** Everything for one pet (the first unless petId says). Reloads when the planner's tasks change, since finishing a dose task updates a med. */
export function useHank({ full = false, petId = null }: { full?: boolean; petId?: string | null } = {}) {
  const supabase = supabaseBrowser();
  const { userId, today, tasksVersion, refresh } = useData();
  const [data, setData] = useState<HankData>(EMPTY);
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (!userId) return;
    const n = ++seq.current;
    // species and sort come with the Pets SQL update; fall back to the basics before it runs.
    let petsR = await supabase
      .from("pets")
      .select(full ? "id, name, money_category, species, sort" : "id, name, species, sort")
      .order("sort")
      .order("created_at");
    if (petsR.error)
      petsR = (await supabase
        .from("pets")
        .select(full ? "id, name, money_category" : "id, name")
        .order("created_at")) as typeof petsR;
    const pets = ((petsR.data ?? []) as unknown as Pet[]).map((p) => ({ ...p, species: p.species ?? "dog" }));
    const pet = pets.find((p) => p.id === petId) ?? pets[0] ?? null;
    if (!pet) {
      if (n === seq.current) setData({ ...EMPTY, loaded: true, pets });
      return;
    }
    const [itemsR, checksR, medsR, visitsR, weightsR, moneyR, catsR, shotsR] = await Promise.all([
      supabase.from("pet_care_items").select("*").eq("pet_id", pet.id).eq("archived", false).order("sort"),
      supabase.from("pet_care_checks").select("item_id").eq("day", today),
      supabase.from("pet_meds").select("*").eq("pet_id", pet.id).eq("active", true).order("created_at"),
      supabase
        .from("pet_vet_visits")
        .select(full ? "*, txn:transactions(import_key, description, posted_on)" : "*")
        .eq("pet_id", pet.id)
        .order("visit_on", { ascending: false })
        .limit(full ? 200 : 20),
      full ? supabase.from("pet_weights").select("*").eq("pet_id", pet.id).order("day").limit(400) : Promise.resolve({ data: [] }),
      full ? supabase.from("money_settings").select("set_up_at").maybeSingle() : Promise.resolve({ data: null }),
      full
        ? supabase.from("transactions").select("category").lt("amount", 0).order("posted_on", { ascending: false }).limit(2000)
        : Promise.resolve({ data: [] }),
      full ? supabase.from("pet_shots").select("*").eq("pet_id", pet.id).order("created_at") : Promise.resolve({ data: [], error: null }),
    ]);
    const categories = [
      ...new Set(((catsR.data ?? []) as { category: string | null }[]).map((r) => r.category?.trim()).filter(Boolean) as string[]),
    ]
      .filter((c) => !NOT_SPENDING.has(c))
      .sort((a, b) => a.localeCompare(b));
    if (n !== seq.current) return;
    setData({
      loaded: true,
      pets,
      pet,
      items: (itemsR.data ?? []) as CareItem[],
      checked: new Set((checksR.data ?? []).map((c) => c.item_id as string)),
      meds: (medsR.data ?? []) as PetMed[],
      visits: ((visitsR.data ?? []) as unknown as VetVisit[]).map((v) => ({ ...v, cost: v.cost == null ? null : Number(v.cost) })),
      weights: ((weightsR.data ?? []) as Weight[]).map((w) => ({ ...w, lbs: Number(w.lbs) })),
      moneyOn: !!(moneyR.data as { set_up_at?: string | null } | null)?.set_up_at,
      categories,
      shots: (shotsR.data ?? []) as PetShot[],
      shotsReady: !shotsR.error,
    });
  }, [supabase, userId, today, full, petId]);

  // Initial load, and again whenever today's tasks change (a dose task finished on Today updates the med).
  useEffect(() => {
    const t = setTimeout(load, 100);
    return () => clearTimeout(t);
  }, [load, tasksVersion]);

  // Checklist ticks from the other device.
  useEffect(() => {
    if (!userId) return;
    const ch = supabase
      .channel(`hank-${userId}-${full ? "page" : "tile"}-${petId ?? "first"}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "pet_care_checks", filter: `user_id=eq.${userId}` }, () => load())
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [supabase, userId, load, full, petId]);

  const toggle = useCallback(
    async (itemId: string) => {
      if (!userId) return;
      const on = !data.checked.has(itemId);
      setData((d) => {
        const checked = new Set(d.checked);
        if (on) checked.add(itemId);
        else checked.delete(itemId);
        return { ...d, checked };
      });
      const err = await saveLatest(`pet|${itemId}|${today}`, on, async (want) => {
        const { error } = want
          ? await supabase.from("pet_care_checks").upsert({ item_id: itemId, user_id: userId, day: today }, { onConflict: "item_id,day" })
          : await supabase.from("pet_care_checks").delete().eq("item_id", itemId).eq("day", today);
        return error?.message ?? null;
      });
      if (err) {
        console.warn(err);
        load();
      }
    },
    [supabase, userId, today, data.checked, load],
  );

  const setup = useCallback(
    async (name: string, species: Species = "dog", onCreated?: (id: string) => void) => {
      if (!userId) return "Not signed in";
      const row = {
        user_id: userId,
        name: name.trim().slice(0, 40) || "Hank",
        ...(species !== "dog" ? { species } : {}),
        sort: data.pets.length,
      };
      let ins = await supabase.from("pets").insert(row).select("id").single();
      // Before the Pets SQL update there's no species/sort column: a dog still works.
      if (ins.error && species === "dog")
        ins = await supabase.from("pets").insert({ user_id: userId, name: row.name }).select("id").single();
      if (ins.error) return /species|sort/.test(ins.error.message) ? "Run the Pets SQL update in Supabase first." : ins.error.message;
      const pet = ins.data;
      const r1 = await supabase
        .from("pet_care_items")
        .insert(STARTER_CHECKLIST[species].map((label, i) => ({ pet_id: pet.id, user_id: userId, label, sort: i })));
      const r2 = STARTER_MEDS[species].length
        ? await supabase.from("pet_meds").insert(STARTER_MEDS[species].map((m) => ({ ...m, pet_id: pet.id, user_id: userId })))
        : { error: null };
      onCreated?.(pet.id);
      await load();
      return r1.error?.message ?? r2.error?.message ?? null;
    },
    [supabase, userId, load, data.pets.length],
  );

  /** After a med or visit changes: create any due dog_care tasks, then refresh Today and this view. */
  const sync = useCallback(async () => {
    await supabase.rpc("pet_due_tasks", { p_today: today });
    await Promise.all([refresh(), load()]);
  }, [supabase, today, refresh, load]);

  return { ...data, reload: load, toggle, setup, sync, supabase, userId, today };
}
