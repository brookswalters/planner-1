"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useData } from "@/components/DataProvider";
import {
  buildGroceries,
  aisleOf,
  dueStaples,
  mondayOf,
  normName,
  type Staple,
  type GroceryItem,
  type MealSettings,
  type PlanEntry,
  type Recipe,
  type Slot,
} from "@/lib/meals";
import { grossSpent, type Txn } from "@/lib/money";
import { aislesFor, rememberAisle } from "@/lib/grocery-aisles";
import { saveLatest } from "@/components/saveLatest";
import { supabaseBrowser } from "@/lib/supabase/client";
import { addDays } from "@/lib/time";

type Pantry = { id: string; name: string };
export type GrocerySpend = { category: string; spent: number; budget: number | null } | null;

const DEFAULTS: MealSettings = { dinner_time: "18:00", thaw_time: "08:00", grocery_category: "Groceries" };

/** Everything on the Meals page for one plan week. */
export function useMeals() {
  const [supabase] = useState(supabaseBrowser);
  const { userId, today, refresh } = useData();
  const [week, setWeek] = useState(() => mondayOf(today));
  const [loaded, setLoaded] = useState(false);
  const [settings, setSettings] = useState<MealSettings>(DEFAULTS);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [plan, setPlan] = useState<PlanEntry[]>([]);
  const [groceries, setGroceries] = useState<GroceryItem[]>([]);
  const [pantry, setPantry] = useState<Pantry[]>([]);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [spend, setSpend] = useState<GrocerySpend>(null);
  const [staples, setStaples] = useState<Staple[]>([]);
  const seq = useRef(0);
  const topping = useRef(false);

  const load = useCallback(async () => {
    if (!userId) return;
    const n = ++seq.current;
    const [sR, rR, pR, gR, fR, stR] = await Promise.all([
      supabase.from("meal_settings").select("dinner_time, thaw_time, grocery_category").maybeSingle(),
      supabase.from("recipes").select("*").order("title"),
      supabase.from("meal_plan").select("id, day, slot, recipe_id, custom").gte("day", week).lte("day", addDays(week, 6)),
      supabase.from("grocery_items").select("*").eq("week_of", week).order("created_at"),
      supabase.from("pantry_items").select("id, name").order("created_at"),
      supabase.from("grocery_staples").select("name_key, name, every_days, last_bought").order("name"),
    ]);
    if (n !== seq.current) return;
    const st = (stR.data ?? []) as Staple[];
    let list = (gR.data ?? []) as GroceryItem[];
    // Staples that are due go back on this week's list (only when looking at this week).
    const due = week === mondayOf(today) ? dueStaples(st, list.filter((g) => !g.checked).map((g) => g.name), today) : [];
    if (due.length && !topping.current) {
      topping.current = true;
      try {
        const aisles = await aislesFor(supabase, due.map((d) => d.name)).catch(() => new Map<string, string>());
        await supabase
          .from("grocery_items")
          .insert(due.map((d) => ({ name: d.name, qty: null, aisle: aisles.get(d.name) ?? aisleOf(d.name), auto: false, week_of: week })));
        const again = await supabase.from("grocery_items").select("*").eq("week_of", week).order("created_at");
        list = (again.data ?? list) as GroceryItem[];
      } finally {
        topping.current = false;
      }
      if (n !== seq.current) return;
    }
    setStaples(st);
    const s = sR.data as MealSettings | null;
    setSettings(
      s ? { dinner_time: s.dinner_time.slice(0, 5), thaw_time: s.thaw_time.slice(0, 5), grocery_category: s.grocery_category } : DEFAULTS,
    );
    setRecipes((rR.data ?? []) as Recipe[]);
    setPlan((pR.data ?? []) as PlanEntry[]);
    setGroceries(list);
    setPantry((fR.data ?? []) as Pantry[]);
    setLoaded(true);
  }, [supabase, userId, week, today]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  // This month's grocery spending from Money (owner-only; stays on this page).
  const category = settings.grocery_category;
  useEffect(() => {
    if (!userId || !category) return;
    let live = true;
    const ym = today.slice(0, 7);
    void Promise.all([
      supabase.from("money_settings").select("set_up_at").maybeSingle(),
      supabase
        .from("transactions")
        .select("category, amount, posted_on")
        .eq("category", category)
        .gte("posted_on", `${ym}-01`)
        .lte("posted_on", `${ym}-31`),
      supabase.from("budgets").select("monthly").eq("category", category).maybeSingle(),
    ]).then(([ms, tx, b]) => {
      if (!live) return;
      if (ms.error || !ms.data?.set_up_at) return setSpend(null);
      const txns = (tx.data ?? []).map((t) => ({ ...t, amount: Number(t.amount) })) as unknown as Txn[];
      setSpend({ category, spent: grossSpent(txns, category, ym), budget: b.data ? Number(b.data.monthly) || null : null });
    });
    return () => {
      live = false;
    };
  }, [supabase, userId, category, today]);

  const recipeMap = useMemo(() => new Map(recipes.map((r) => [r.id, r])), [recipes]);

  /** Rebuild the week's grocery list from its plan. Checked and hand-added items are kept. */
  const rebuild = useCallback(
    async (wk = week) => {
      const [pR, rR, gR, fR] = await Promise.all([
        supabase.from("meal_plan").select("id, day, slot, recipe_id, custom").gte("day", wk).lte("day", addDays(wk, 6)),
        supabase.from("recipes").select("*"),
        supabase.from("grocery_items").select("*").eq("week_of", wk),
        supabase.from("pantry_items").select("name"),
      ]);
      const rmap = new Map(((rR.data ?? []) as Recipe[]).map((r) => [r.id, r]));
      const { items, skipped: sk } = buildGroceries(
        (pR.data ?? []) as PlanEntry[],
        rmap,
        (fR.data ?? []).map((f) => f.name as string),
      );
      const existing = (gR.data ?? []) as GroceryItem[];
      const keep = new Set(existing.filter((g) => g.checked || !g.auto).map((g) => normName(g.name)));
      const stale = existing.filter((g) => g.auto && !g.checked).map((g) => g.id);
      if (stale.length) await supabase.from("grocery_items").delete().in("id", stale);
      const fresh = items.filter((i) => !keep.has(normName(i.name)));
      // where you've put these before wins over the recipe's aisle
      const saved = await aislesFor(supabase, fresh.map((i) => i.name)).catch(() => new Map<string, string>());
      const rows = fresh
        .map((i) => ({ name: i.name, qty: i.qty, aisle: saved.get(i.name) ?? i.aisle, from_recipe: i.from_recipe, auto: true, checked: false, week_of: wk }));
      if (rows.length) await supabase.from("grocery_items").insert(rows);
      if (wk === week) setSkipped(sk);
    },
    [supabase, week],
  );

  /** After the plan changes: rebuild groceries, make tonight's dinner task if today changed, reload. */
  const afterPlan = useCallback(
    async (days: string[]) => {
      const weeks = [...new Set(days.map(mondayOf))];
      for (const wk of weeks) await rebuild(wk);
      if (days.includes(today)) {
        await supabase.rpc("meal_tasks", { p_today: today });
        await refresh();
      }
      await load();
    },
    [rebuild, today, supabase, refresh, load],
  );

  const setMeal = useCallback(
    async (day: string, slot: Slot, what: { recipe_id: string } | { custom: string }, existingId?: string) => {
      const row =
        "recipe_id" in what ? { recipe_id: what.recipe_id, custom: null } : { recipe_id: null, custom: what.custom.trim().slice(0, 200) };
      const days = [day];
      if (existingId) {
        const old = plan.find((p) => p.id === existingId);
        if (old) days.push(old.day);
        const { error } = await supabase
          .from("meal_plan")
          .update({ day, slot, ...row })
          .eq("id", existingId);
        if (error) return error.message;
      } else {
        const { error } = await supabase.from("meal_plan").insert({ day, slot, ...row });
        if (error) return error.message;
      }
      await afterPlan(days);
      return null;
    },
    [supabase, plan, afterPlan],
  );

  const removeMeal = useCallback(
    async (id: string) => {
      const old = plan.find((p) => p.id === id);
      await supabase.from("meal_plan").delete().eq("id", id);
      await afterPlan(old ? [old.day] : []);
    },
    [supabase, plan, afterPlan],
  );

  const saveRecipe = useCallback(
    async (r: Omit<Recipe, "id"> & { id?: string }) => {
      const { id, ...row } = r;
      const res = id
        ? await supabase
            .from("recipes")
            .update({ ...row, updated_at: new Date().toISOString() })
            .eq("id", id)
            .select("id")
            .single()
        : await supabase.from("recipes").insert(row).select("id").single();
      if (res.error) return { error: res.error.message, id: null };
      // A planned recipe's ingredients or times may have changed.
      if (id && plan.some((p) => p.recipe_id === id)) await afterPlan(plan.filter((p) => p.recipe_id === id).map((p) => p.day));
      else await load();
      return { error: null, id: res.data.id as string };
    },
    [supabase, plan, afterPlan, load],
  );

  const deleteRecipe = useCallback(
    async (id: string) => {
      const days = plan.filter((p) => p.recipe_id === id).map((p) => p.day);
      await supabase.from("recipes").delete().eq("id", id);
      if (days.length) await afterPlan(days);
      else await load();
    },
    [supabase, plan, afterPlan, load],
  );

  const grocery = {
    toggle: async (g: GroceryItem) => {
      setGroceries((list) => list.map((x) => (x.id === g.id ? { ...x, checked: !x.checked } : x)));
      await saveLatest(`grocery|${g.id}`, !g.checked, async (checked) => {
        const { error } = await supabase.from("grocery_items").update({ checked }).eq("id", g.id);
        return error?.message ?? null;
      });
      // Checking off a staple counts as buying it; unchecking undoes that.
      const st = staples.find((x) => x.name_key === normName(g.name));
      if (st) {
        const last_bought = !g.checked ? today : null;
        setStaples((l) => l.map((x) => (x.name_key === st.name_key ? { ...x, last_bought } : x)));
        await supabase.from("grocery_staples").update({ last_bought }).eq("name_key", st.name_key);
      }
    },
    add: async (name: string, qty: string) => {
      const n = name.trim().slice(0, 200);
      const aisle = (await aislesFor(supabase, [n])).get(n)!;
      await supabase.from("grocery_items").insert({ name: n, qty: qty.trim() || null, aisle, auto: false, week_of: week });
      await load();
    },
    /** Put several things on this week's list, skipping ones already on it. Returns how many were added. */
    addMany: async (names: string[]) => {
      const on = new Set(groceries.filter((g) => !g.checked).map((g) => normName(g.name)));
      const fresh = [...new Map(names.map((n) => n.trim().slice(0, 200)).filter(Boolean).map((n) => [normName(n), n])).entries()]
        .filter(([k]) => !on.has(k))
        .map(([, n]) => n);
      if (!fresh.length) return 0;
      const aisles = await aislesFor(supabase, fresh);
      await supabase.from("grocery_items").insert(fresh.map((n) => ({ name: n, qty: null, aisle: aisles.get(n)!, auto: false, week_of: week })));
      await load();
      return fresh.length;
    },
    move: async (id: string, aisle: string) => {
      const g = groceries.find((x) => x.id === id);
      setGroceries((list) => list.map((x) => (x.id === id ? { ...x, aisle } : x)));
      await supabase.from("grocery_items").update({ aisle }).eq("id", id);
      if (g) await rememberAisle(supabase, g.name, aisle);
    },
    remove: async (id: string) => {
      const g = groceries.find((x) => x.id === id);
      setGroceries((list) => list.filter((x) => x.id !== id));
      await supabase.from("grocery_items").delete().eq("id", id);
      // Removing a staple skips it this time; it comes back next cycle.
      const st = g && staples.find((x) => x.name_key === normName(g.name));
      if (st) {
        setStaples((l) => l.map((x) => (x.name_key === st.name_key ? { ...x, last_bought: today } : x)));
        await supabase.from("grocery_staples").update({ last_bought: today }).eq("name_key", st.name_key);
      }
    },
    clearChecked: async () => {
      const ids = groceries.filter((g) => g.checked).map((g) => g.id);
      if (ids.length) await supabase.from("grocery_items").delete().in("id", ids);
      await load();
    },
  };

  const fridge = {
    add: async (names: string[]) => {
      const have = new Set(pantry.map((p) => p.name.toLowerCase()));
      const rows = [...new Set(names.map((n) => n.trim().slice(0, 100)).filter((n) => n && !have.has(n.toLowerCase())))].map((name) => ({
        name,
      }));
      if (rows.length) await supabase.from("pantry_items").insert(rows);
      await rebuild();
      await load();
    },
    remove: async (id: string) => {
      setPantry((list) => list.filter((p) => p.id !== id));
      await supabase.from("pantry_items").delete().eq("id", id);
      await rebuild();
      await load();
    },
    clear: async () => {
      await supabase.from("pantry_items").delete().not("id", "is", null);
      await rebuild();
      await load();
    },
  };

  const saveSettings = useCallback(
    async (s: MealSettings) => {
      const { error } = await supabase
        .from("meal_settings")
        .upsert({ ...s, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
      if (!error) {
        // Tonight's tasks pick up a new dinner or thaw time.
        await supabase.from("tasks").delete().eq("source", "meals").eq("plan_date", today).in("status", ["todo", "doing"]);
        await supabase.rpc("meal_tasks", { p_today: today });
        await refresh();
        await load();
      }
      return error?.message ?? null;
    },
    [supabase, today, refresh, load],
  );

  const staple = {
    isStaple: (name: string) => staples.some((x) => x.name_key === normName(name)),
    /** Make something a staple, or stop. bought: it's already checked off this time. */
    toggle: async (name: string, bought = false) => {
      const key = normName(name);
      if (!key) return;
      if (staples.some((x) => x.name_key === key)) {
        setStaples((l) => l.filter((x) => x.name_key !== key));
        await supabase.from("grocery_staples").delete().eq("name_key", key);
        return;
      }
      const row = { name_key: key, name: name.trim().slice(0, 200), every_days: 7, last_bought: bought ? today : null };
      setStaples((l) => [...l, row].sort((a, b) => a.name.localeCompare(b.name)));
      await supabase.from("grocery_staples").upsert(row, { onConflict: "user_id,name_key" });
    },
    setEvery: async (key: string, every_days: number) => {
      setStaples((l) => l.map((x) => (x.name_key === key ? { ...x, every_days } : x)));
      await supabase.from("grocery_staples").update({ every_days }).eq("name_key", key);
    },
  };

  return {
    loaded,
    staples,
    staple,
    today,
    week,
    setWeek,
    settings,
    saveSettings,
    recipes,
    recipeMap,
    plan,
    groceries,
    pantry,
    skipped,
    spend,
    setMeal,
    removeMeal,
    saveRecipe,
    deleteRecipe,
    rebuild,
    grocery,
    fridge,
    reload: load,
  };
}

export type MealsApi = ReturnType<typeof useMeals>;
