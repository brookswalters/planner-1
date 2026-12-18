"use client";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { rateAfterDinner } from "@/lib/meals";
import { supabaseBrowser } from "@/lib/supabase/client";
import { addDays } from "@/lib/time";

type Last = { mealId: string; recipeId: string; title: string; rating: number | null };
const askedKey = (uid: string, mealId: string) => `lifehub:dinner-rated:${uid}:${mealId}`;

/** Today: "How was last night's dinner?" A 👍 or 👎 sets the recipe's stars, which Plan my week leans on. */
export function DinnerRateTile() {
  const { userId, today } = useData();
  const [last, setLast] = useState<Last | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    void (async () => {
      const { data } = await supabaseBrowser()
        .from("meal_plan")
        .select("id, recipe_id, recipes(title, rating)")
        .eq("day", addDays(today, -1))
        .eq("slot", "dinner")
        .not("recipe_id", "is", null)
        .limit(1)
        .maybeSingle();
      const r = data?.recipes as unknown as { title: string; rating: number | null } | null;
      if (!live || !data || !r || localStorage.getItem(askedKey(userId, data.id as string))) return;
      setLast({ mealId: data.id as string, recipeId: data.recipe_id as string, title: r.title, rating: r.rating });
    })();
    return () => {
      live = false;
    };
  }, [userId, today]);
  if (!last || !userId) return null;
  const answer = async (liked: boolean | null) => {
    localStorage.setItem(askedKey(userId, last.mealId), "1");
    if (liked === null) return setLast(null);
    const { error } = await supabaseBrowser()
      .from("recipes")
      .update({ rating: rateAfterDinner(last.rating, liked) })
      .eq("id", last.recipeId);
    setSaved(error ? `Couldn't save: ${error.message}` : liked ? "Noted. Plan my week will pick it more." : "Noted. Plan my week will skip it when it can.");
    setTimeout(() => setLast(null), 2500);
  };
  return (
    <section className="card p-4" aria-label="Last night's dinner">
      <p className="font-semibold">How was last night&apos;s {last.title}?</p>
      {saved ? (
        <p className="mt-2 text-sm text-stone-500" role="status">
          {saved}
        </p>
      ) : (
        <div className="mt-2 flex flex-wrap gap-2">
          <button className="btn-outline" onClick={() => void answer(true)}>
            👍 Make again
          </button>
          <button className="btn-outline" onClick={() => void answer(false)}>
            👎 Not again
          </button>
          <button className="btn-ghost ml-auto" onClick={() => void answer(null)}>
            Skip
          </button>
        </div>
      )}
    </section>
  );
}
