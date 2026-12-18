"use client";
import { CookMode } from "./CookMode";
import { ShoppingMode } from "./ShoppingMode";
import { prepare } from "@/components/calendar/ScreenshotImport";
import Link from "next/link";
import { useEffect, useMemo, useState, type DragEvent, type ReactNode } from "react";
import { Sheet } from "@/components/Sheet";
import { useData } from "@/components/DataProvider";
import { supabaseBrowser } from "@/lib/supabase/client";
import {
  AISLES,
  aisleName,
  aisleOf,
  groupByAisle,
  matchRecipes,
  STAPLE_EVERY,
  parseIngredientLine,
  SLOTS,
  shopDays,
  thawFor,
  type Ingredient,
  type MealSettings,
  type PlanEntry,
  type Recipe,
  type Slot,
} from "@/lib/meals";
import { money as usd } from "@/lib/money";
import { addDays, formatClock, longDate, prettyDate, weekDates } from "@/lib/time";
import { useMeals, type MealsApi } from "./useMeals";

const H2 = ({ children }: { children: ReactNode }) => (
  <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">{children}</h2>
);
const SLOT_LABEL: Record<Slot, string> = { breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner" };
const clock = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return formatClock(h * 60 + m);
};
const mins = (r: Pick<Recipe, "prep_min" | "cook_min">) => (r.prep_min ?? 0) + (r.cook_min ?? 0);

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm text-stone-500">{label}</span>
      {children}
    </label>
  );
}

type Tab = "plan" | "recipes" | "groceries" | "fridge";

export function MealsView() {
  const m = useMeals();
  const [tab, setTab] = useState<Tab>("plan");
  // /meals#groceries opens that tab (the 🛒 on a "Get groceries" task links here)
  useEffect(() => {
    const go = () => {
      const h = window.location.hash.slice(1);
      if (h === "plan" || h === "recipes" || h === "groceries" || h === "fridge") setTab(h);
    };
    go();
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, []);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [openRecipe, setOpenRecipe] = useState<Recipe | null>(null);
  const [editing, setEditing] = useState<Partial<Recipe> | null>(null);
  const [adding, setAdding] = useState(false);

  const tonight = m.plan.find((p) => p.day === m.today && p.slot === "dinner");
  const tonightName = tonight ? (tonight.recipe_id ? m.recipeMap.get(tonight.recipe_id)?.title : tonight.custom) : null;
  const left = m.groceries.filter((g) => !g.checked).length;

  if (!m.loaded) return <p className="mx-auto max-w-5xl text-stone-500">Loading…</p>;
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Meals</h1>
          <p className="text-sm text-stone-500">
            {tonightName ? `Tonight: ${tonightName} · dinner at ${clock(m.settings.dinner_time)}` : "Nothing planned for dinner tonight"}
          </p>
        </div>
        <button className="btn-ghost" onClick={() => setSettingsOpen(true)}>
          Settings
        </button>
      </header>

      <div className="flex gap-1 overflow-x-auto" role="tablist" aria-label="Meals sections">
        {(
          [
            ["plan", "Plan"],
            ["recipes", `Recipes${m.recipes.length ? ` (${m.recipes.length})` : ""}`],
            ["groceries", `Groceries${left ? ` (${left})` : ""}`],
            ["fridge", "Fridge"],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`btn shrink-0 px-4 ${tab === id ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "text-stone-600 dark:text-stone-400"}`}
          >
            {id === "fridge" ? `🧊 ${label}${m.pantry.length ? ` (${m.pantry.length})` : ""}` : label}
          </button>
        ))}
      </div>

      {tab === "plan" && <PlanTab m={m} onOpenRecipe={setOpenRecipe} onAddRecipe={() => setAdding(true)} />}
      {tab === "recipes" && <RecipesTab m={m} onOpen={setOpenRecipe} onAdd={() => setAdding(true)} />}
      {tab === "groceries" && <GroceriesTab m={m} />}
      {tab === "fridge" && <FridgeTab m={m} onOpen={setOpenRecipe} />}

      {openRecipe && (
        <RecipeSheet
          m={m}
          recipe={m.recipeMap.get(openRecipe.id) ?? openRecipe}
          onClose={() => setOpenRecipe(null)}
          onEdit={(r) => {
            setOpenRecipe(null);
            setEditing(r);
          }}
        />
      )}
      {adding && (
        <ImportSheet
          onClose={() => setAdding(false)}
          onDraft={(d) => {
            setAdding(false);
            setEditing(d);
          }}
        />
      )}
      {editing && <RecipeForm m={m} draft={editing} onClose={() => setEditing(null)} />}
      {settingsOpen && <SettingsSheet m={m} onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}

// ---- Plan ----------------------------------------------------------------------------------------

function WeekNav({ m }: { m: MealsApi }) {
  const thisWeek = weekDates(m.today)[0];
  return (
    <div className="flex items-center gap-2">
      <button className="btn-outline min-h-11 px-3" aria-label="Previous week" onClick={() => m.setWeek(addDays(m.week, -7))}>
        ‹
      </button>
      <span className="min-w-36 text-center font-medium">
        {m.week === thisWeek
          ? "This week"
          : m.week === addDays(thisWeek, 7)
            ? "Next week"
            : `Week of ${longDate(m.week).replace(/^\w+, /, "")}`}
      </span>
      <button className="btn-outline min-h-11 px-3" aria-label="Next week" onClick={() => m.setWeek(addDays(m.week, 7))}>
        ›
      </button>
    </div>
  );
}

type PickTarget = { day: string; slot: Slot; entry?: PlanEntry };

function PlanTab({ m, onOpenRecipe, onAddRecipe }: { m: MealsApi; onOpenRecipe: (r: Recipe) => void; onAddRecipe: () => void }) {
  const [pick, setPick] = useState<PickTarget | null>(null);
  const [auto, setAuto] = useState(false);
  const [over, setOver] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const days = weekDates(m.week);
  const tray = m.recipes.filter((r) => r.title.toLowerCase().includes(q.toLowerCase()));

  const drop = async (e: DragEvent, day: string, slot: Slot) => {
    e.preventDefault();
    setOver(null);
    const recipe = e.dataTransfer.getData("text/x-recipe");
    const meal = e.dataTransfer.getData("text/x-meal");
    const existing = m.plan.find((p) => p.day === day && p.slot === slot);
    if (recipe) await m.setMeal(day, slot, { recipe_id: recipe }, existing?.id);
    else if (meal && meal !== existing?.id) {
      const moving = m.plan.find((p) => p.id === meal);
      if (!moving) return;
      if (existing) await m.removeMeal(existing.id);
      await m.setMeal(day, slot, moving.recipe_id ? { recipe_id: moving.recipe_id } : { custom: moving.custom ?? "" }, moving.id);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[14rem_1fr]">
      {/* Recipe tray: drag onto a day (iPad and desktop). Tapping a slot works everywhere. */}
      <aside className="card hidden h-fit space-y-2 p-3 lg:sticky lg:top-4 lg:block" aria-label="Recipes to drag">
        <H2>Drag onto a day</H2>
        <input
          className="input"
          placeholder="Search recipes"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search recipes"
        />
        <ul className="max-h-[60vh] space-y-1 overflow-y-auto">
          {tray.map((r) => (
            <li key={r.id}>
              <div
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData("text/x-recipe", r.id);
                  e.dataTransfer.effectAllowed = "copy";
                }}
                className="flex min-h-11 cursor-grab items-center rounded-lg border border-stone-200 bg-white px-3 text-sm active:cursor-grabbing dark:border-stone-700 dark:bg-stone-900"
              >
                <span className="truncate">{r.title}</span>
              </div>
            </li>
          ))}
        </ul>
        {m.recipes.length === 0 && <p className="text-sm text-stone-500">No recipes yet.</p>}
        <button className="btn-outline w-full" onClick={onAddRecipe}>
          Add a recipe
        </button>
      </aside>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <WeekNav m={m} />
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm text-stone-500">Tap a meal to plan it. The grocery list updates itself.</p>
            {m.recipes.length >= 2 && addDays(m.week, 6) >= m.today && (
              <button className="btn-outline" onClick={() => setAuto(true)}>
                ✨ Plan my week
              </button>
            )}
          </div>
        </div>
        {auto && <PlanWeekSheet m={m} onClose={() => setAuto(false)} />}
        <ul className="space-y-2">
          {days.map((day) => {
            const isToday = day === m.today;
            return (
              <li key={day} className={`card p-3 ${isToday ? "ring-2 ring-amber-500" : ""}`}>
                <div className="mb-2 flex items-baseline gap-2">
                  <span className="font-semibold">{prettyDate(day, m.today)}</span>
                  {isToday && <span className="text-xs text-amber-800 dark:text-amber-300">dinner at {clock(m.settings.dinner_time)}</span>}
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  {SLOTS.map((slot) => {
                    const entry = m.plan.find((p) => p.day === day && p.slot === slot);
                    const r = entry?.recipe_id ? m.recipeMap.get(entry.recipe_id) : undefined;
                    const key = `${day}:${slot}`;
                    return (
                      <div
                        key={slot}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setOver(key);
                        }}
                        onDragLeave={() => setOver((o) => (o === key ? null : o))}
                        onDrop={(e) => void drop(e, day, slot)}
                        className={`rounded-xl ${over === key ? "ring-2 ring-amber-500" : ""}`}
                      >
                        {entry ? (
                          <div
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.setData("text/x-meal", entry.id);
                              e.dataTransfer.effectAllowed = "move";
                            }}
                            className={`flex min-h-14 items-center gap-2 rounded-xl px-3 py-2 ${slot === "dinner" ? "bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-amber-100" : "bg-stone-100 dark:bg-stone-800"}`}
                          >
                            <button className="min-w-0 flex-1 text-left" onClick={() => setPick({ day, slot, entry })}>
                              <span className="block text-xs opacity-70">{SLOT_LABEL[slot]}</span>
                              <span className="block truncate font-medium">{r?.title ?? entry.custom}</span>
                              {r && slot === "dinner" && (r.thaw || mins(r) > 0) && (
                                <span className="block truncate text-xs opacity-80">
                                  {[r.thaw && `thaw the ${r.thaw} in the morning`, mins(r) > 0 && `${mins(r)} min`]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </span>
                              )}
                            </button>
                            <button
                              className="h-11 w-11 shrink-0 rounded-full text-lg opacity-60 hover:opacity-100"
                              aria-label={`Remove ${r?.title ?? entry.custom}`}
                              onClick={() => m.removeMeal(entry.id)}
                            >
                              ×
                            </button>
                          </div>
                        ) : (
                          <button
                            className="flex min-h-14 w-full items-center rounded-xl border-2 border-dashed border-stone-200 px-3 text-left text-sm text-stone-500 hover:border-stone-300 dark:border-stone-700"
                            onClick={() => setPick({ day, slot })}
                            aria-label={`Plan ${SLOT_LABEL[slot].toLowerCase()} ${prettyDate(day, m.today)}`}
                          >
                            + {SLOT_LABEL[slot]}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
      {pick && <PickSheet m={m} pick={pick} onClose={() => setPick(null)} onOpenRecipe={onOpenRecipe} />}
    </div>
  );
}

function PickSheet({
  m,
  pick,
  onClose,
  onOpenRecipe,
}: {
  m: MealsApi;
  pick: PickTarget;
  onClose: () => void;
  onOpenRecipe: (r: Recipe) => void;
}) {
  const [q, setQ] = useState("");
  const [custom, setCustom] = useState(pick.entry?.custom ?? "");
  const [busy, setBusy] = useState(false);
  const current = pick.entry?.recipe_id ? m.recipeMap.get(pick.entry.recipe_id) : undefined;
  const list = m.recipes.filter((r) => r.title.toLowerCase().includes(q.toLowerCase()) || r.tags.some((t) => t.includes(q.toLowerCase())));
  const choose = async (what: { recipe_id: string } | { custom: string }) => {
    setBusy(true);
    await m.setMeal(pick.day, pick.slot, what, pick.entry?.id);
    setBusy(false);
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={`${SLOT_LABEL[pick.slot]} · ${prettyDate(pick.day, m.today)}`}>
      <div className="space-y-3">
        {current && (
          <button
            className="btn-outline w-full"
            onClick={() => {
              onClose();
              onOpenRecipe(current);
            }}
          >
            Open {current.title}
          </button>
        )}
        <input
          className="input"
          placeholder="Search your recipes"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search your recipes"
        />
        <ul className="max-h-72 divide-y divide-stone-100 overflow-y-auto dark:divide-stone-800">
          {list.map((r) => (
            <li key={r.id}>
              <button
                className="flex min-h-12 w-full items-center gap-2 text-left disabled:opacity-50"
                disabled={busy}
                onClick={() => choose({ recipe_id: r.id })}
              >
                <span className="flex-1 truncate">{r.title}</span>
                {r.rating && <span className="text-sm text-amber-700">{"★".repeat(r.rating)}</span>}
                {mins(r) > 0 && <span className="tnum text-sm text-stone-500">{mins(r)} min</span>}
              </button>
            </li>
          ))}
          {list.length === 0 && (
            <li className="py-3 text-sm text-stone-500">
              {m.recipes.length ? "No match." : "No saved recipes yet. Add some on the Recipes tab."}
            </li>
          )}
        </ul>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (custom.trim()) void choose({ custom });
          }}
        >
          <input
            className="input flex-1"
            placeholder="Or type it: Leftovers, Eat out…"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            aria-label="Something else"
            maxLength={200}
          />
          <button className="btn-primary" disabled={!custom.trim() || busy}>
            Save
          </button>
        </form>
        {pick.entry && (
          <button className="btn-ghost w-full text-red-700" onClick={() => void m.removeMeal(pick.entry!.id).then(onClose)}>
            Remove from plan
          </button>
        )}
      </div>
    </Sheet>
  );
}

// ---- Recipes -------------------------------------------------------------------------------------

function RecipesTab({ m, onOpen, onAdd }: { m: MealsApi; onOpen: (r: Recipe) => void; onAdd: () => void }) {
  const [q, setQ] = useState("");
  const ql = q.toLowerCase();
  const list = m.recipes.filter(
    (r) =>
      !ql ||
      r.title.toLowerCase().includes(ql) ||
      r.tags.some((t) => t.includes(ql)) ||
      r.ingredients.some((i) => i.name.toLowerCase().includes(ql)),
  );
  return (
    <section className="space-y-3">
      <div className="flex gap-2">
        <input
          className="input flex-1"
          placeholder="Search by name, tag or ingredient"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search recipes"
        />
        <button className="btn-primary" onClick={onAdd}>
          Add recipe
        </button>
      </div>
      {m.recipes.length === 0 ? (
        <div className="card p-6 text-center text-stone-500">
          <p>No recipes yet.</p>
          <p className="text-sm">Paste a link or the recipe text, and Claude turns it into a clean card.</p>
        </div>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {list.map((r) => (
            <li key={r.id}>
              <button className="card flex min-h-16 w-full flex-col items-start p-3 text-left" onClick={() => onOpen(r)}>
                <span className="font-medium">{r.title}</span>
                <span className="text-sm text-stone-500">
                  {[
                    r.rating ? "★".repeat(r.rating) : null,
                    mins(r) ? `${mins(r)} min` : null,
                    `${r.ingredients.length} ingredients`,
                    ...r.tags,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function RecipeSheet({ m, recipe, onClose, onEdit }: { m: MealsApi; recipe: Recipe; onClose: () => void; onEdit: (r: Recipe) => void }) {
  const [day, setDay] = useState(m.today);
  const [msg, setMsg] = useState<string | null>(null);
  const [cooking, setCooking] = useState(false);
  const rate = async (n: number) => {
    await m.saveRecipe({ ...recipe, rating: recipe.rating === n ? null : n });
  };
  if (cooking) return <CookMode title={recipe.title} steps={recipe.steps} ingredients={recipe.ingredients} onExit={() => setCooking(false)} />;
  return (
    <Sheet open onClose={onClose} title={recipe.title} wide>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-stone-600 dark:text-stone-400">
          {recipe.servings && <span>Serves {recipe.servings}</span>}
          {recipe.prep_min ? <span>Prep {recipe.prep_min} min</span> : null}
          {recipe.cook_min ? <span>Cook {recipe.cook_min} min</span> : null}
          {recipe.thaw && <span>Thaw: {recipe.thaw}</span>}
          {recipe.source_url && (
            <a className="underline" href={recipe.source_url} target="_blank" rel="noopener noreferrer">
              Original ↗
            </a>
          )}
        </div>
        {recipe.steps && (
          <button className="btn-primary w-full sm:w-auto" onClick={() => setCooking(true)}>
            👩‍🍳 Cook mode
          </button>
        )}
        <div className="flex gap-1" role="group" aria-label="Rating">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              className={`h-11 w-11 text-2xl ${(recipe.rating ?? 0) >= n ? "text-amber-600" : "text-stone-300 dark:text-stone-600"}`}
              aria-label={`${n} star${n > 1 ? "s" : ""}`}
              aria-pressed={recipe.rating === n}
              onClick={() => rate(n)}
            >
              ★
            </button>
          ))}
        </div>
        <div className="grid gap-4 md:grid-cols-[1fr_1.4fr]">
          <div>
            <H2>Ingredients</H2>
            <ul className="mt-2 space-y-1">
              {recipe.ingredients.map((i, k) => (
                <li key={k}>
                  <span className="tnum text-stone-500">{i.qty}</span> {i.name}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <H2>Steps</H2>
            <ol className="mt-2 space-y-2 whitespace-pre-line">{recipe.steps || <span className="text-stone-500">No steps.</span>}</ol>
          </div>
        </div>
        {recipe.notes && <p className="rounded-lg bg-stone-100 p-3 text-sm dark:bg-stone-800">{recipe.notes}</p>}
        <div className="flex flex-wrap items-end gap-2 border-t border-stone-100 pt-3 dark:border-stone-800">
          <Field label="Plan it for dinner">
            <input type="date" className="input" value={day} onChange={(e) => setDay(e.target.value)} />
          </Field>
          <button
            className="btn-primary"
            onClick={async () => {
              const existing = m.plan.find((p) => p.day === day && p.slot === "dinner");
              const err = await m.setMeal(day, "dinner", { recipe_id: recipe.id }, existing?.id);
              setMsg(err ?? `Planned for ${prettyDate(day, m.today).toLowerCase()}.`);
            }}
          >
            Plan dinner
          </button>
          <button className="btn-outline ml-auto" onClick={() => onEdit(recipe)}>
            Edit
          </button>
          <button
            className="btn-ghost text-red-700"
            onClick={async () => {
              if (!confirm(`Delete ${recipe.title}? It comes off the meal plan too.`)) return;
              await m.deleteRecipe(recipe.id);
              onClose();
            }}
          >
            Delete
          </button>
        </div>
        {msg && <p className="text-sm text-stone-600">{msg}</p>}
      </div>
    </Sheet>
  );
}

function ImportSheet({ onClose, onDraft }: { onClose: () => void; onDraft: (d: Partial<Recipe>) => void }) {
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isUrl = /^https?:\/\/\S+$/i.test(input.trim());
  const read = async (photo?: File) => {
    setBusy(true);
    setError(null);
    const img = photo ? await prepare(photo).catch(() => null) : null;
    if (photo && !img) {
      setBusy(false);
      return setError("Couldn't open that picture. Try another one.");
    }
    const res = await fetch("/api/meals/import", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(img ? { image: img.data, mediaType: img.mediaType } : isUrl ? { url: input.trim() } : { text: input }),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => null) : null;
    setBusy(false);
    if (!res?.ok || !data) return setError(data?.error ?? "Couldn't reach the server. Check your connection.");
    onDraft({ ...data, rating: null, notes: null });
  };
  return (
    <Sheet open onClose={onClose} title="Add a recipe">
      <div className="space-y-3">
        <p className="text-sm text-stone-500">
          Paste a recipe link or the recipe text, or pick a photo of a recipe card or cookbook page. Claude cleans it into ingredients and steps, and you check it before saving.
        </p>
        <textarea
          className="input min-h-36"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="https://… or the recipe"
          aria-label="Recipe link or text"
          maxLength={30000}
        />
        {error && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
        <button className="btn-primary w-full" disabled={busy || input.trim().length < (isUrl ? 8 : 20)} onClick={() => read()}>
          {busy ? "Reading…" : isUrl ? "Read the link" : "Clean it up"}
        </button>
        <label className={`btn-outline w-full cursor-pointer ${busy ? "pointer-events-none opacity-50" : ""}`}>
          📷 From a photo or screenshot
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            aria-label="Recipe photo"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void read(f);
            }}
          />
        </label>
        <button className="btn-ghost w-full" onClick={() => onDraft({ ingredients: [], tags: [] })}>
          Type it in myself
        </button>
      </div>
    </Sheet>
  );
}

const lineOf = (i: Ingredient) => [i.qty, i.name].filter(Boolean).join(" ");

function RecipeForm({ m, draft, onClose }: { m: MealsApi; draft: Partial<Recipe>; onClose: () => void }) {
  const [title, setTitle] = useState(draft.title ?? "");
  const [lines, setLines] = useState((draft.ingredients ?? []).map(lineOf).join("\n"));
  const [steps, setSteps] = useState(draft.steps ?? "");
  const [servings, setServings] = useState(draft.servings ? String(draft.servings) : "");
  const [prep, setPrep] = useState(draft.prep_min != null ? String(draft.prep_min) : "");
  const [cook, setCook] = useState(draft.cook_min != null ? String(draft.cook_min) : "");
  const [tags, setTags] = useState((draft.tags ?? []).join(", "));
  const [thaw, setThaw] = useState(draft.thaw ?? "");
  const [notes, setNotes] = useState(draft.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Keep Claude's (or the saved) aisle for lines that weren't changed.
  const known = useMemo(() => new Map((draft.ingredients ?? []).map((i) => [lineOf(i), i])), [draft.ingredients]);
  const ingredients = lines
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => known.get(l) ?? parseIngredientLine(l));
  const suggestThaw = thawFor(ingredients);
  const num = (s: string, max: number) => (s.trim() === "" ? null : Math.max(0, Math.min(max, Math.round(Number(s) || 0))));

  const save = async () => {
    if (!title.trim()) return setError("Give it a name.");
    setBusy(true);
    const res = await m.saveRecipe({
      id: draft.id,
      title: title.trim().slice(0, 200),
      source_url: draft.source_url ?? null,
      ingredients: ingredients
        .map((i) => ({ name: i.name.slice(0, 120), qty: i.qty.slice(0, 60), aisle: i.aisle || aisleOf(i.name) }))
        .slice(0, 80),
      steps: steps.trim() || null,
      tags: [
        ...new Set(
          tags
            .split(",")
            .map((t) => t.trim().toLowerCase())
            .filter(Boolean),
        ),
      ].slice(0, 8),
      rating: draft.rating ?? null,
      notes: notes.trim() || null,
      servings: num(servings, 100) || null,
      prep_min: num(prep, 1440),
      cook_min: num(cook, 1440),
      thaw: thaw.trim().slice(0, 40) || null,
    });
    setBusy(false);
    if (res.error) return setError(res.error);
    onClose();
  };

  return (
    <Sheet open onClose={onClose} title={draft.id ? "Edit recipe" : "Check and save"} wide>
      <div className="space-y-3">
        <Field label="Name">
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
        </Field>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Serves">
            <input
              className="input tnum"
              inputMode="numeric"
              value={servings}
              onChange={(e) => setServings(e.target.value.replace(/\D/g, ""))}
            />
          </Field>
          <Field label="Prep (min)">
            <input className="input tnum" inputMode="numeric" value={prep} onChange={(e) => setPrep(e.target.value.replace(/\D/g, ""))} />
          </Field>
          <Field label="Cook (min)">
            <input className="input tnum" inputMode="numeric" value={cook} onChange={(e) => setCook(e.target.value.replace(/\D/g, ""))} />
          </Field>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Ingredients (one per line)">
            <textarea className="input min-h-48 font-mono text-sm" value={lines} onChange={(e) => setLines(e.target.value)} />
          </Field>
          <Field label="Steps">
            <textarea className="input min-h-48 text-sm" value={steps} onChange={(e) => setSteps(e.target.value)} />
          </Field>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Tags (comma separated)">
            <input className="input" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="chicken, quick" />
          </Field>
          <Field label="Needs thawing (makes a morning task)">
            <div className="flex gap-2">
              <input
                className="input flex-1"
                value={thaw}
                onChange={(e) => setThaw(e.target.value)}
                placeholder="e.g. chicken"
                maxLength={40}
              />
              {!thaw && suggestThaw && (
                <button type="button" className="btn-outline shrink-0" onClick={() => setThaw(suggestThaw)}>
                  {suggestThaw}?
                </button>
              )}
            </div>
          </Field>
        </div>
        <Field label="Notes">
          <textarea className="input min-h-16" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button className="btn-primary w-full" disabled={busy} onClick={save}>
          {busy ? "Saving…" : "Save recipe"}
        </button>
      </div>
    </Sheet>
  );
}

// ---- Plan my week (Claude suggests dinners for open days; you check them first) -------------------

type DinnerPick = { day: string; recipe_id: string; why: string; on: boolean };

function PlanWeekSheet({ m, onClose }: { m: MealsApi; onClose: () => void }) {
  const [picks, setPicks] = useState<DinnerPick[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let live = true;
    void (async () => {
      const res = await fetch("/api/meals/plan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ week: m.week }) }).catch(() => null);
      const data = res ? await res.json().catch(() => null) : null;
      if (!live) return;
      setBusy(false);
      if (!res?.ok || !data) return setNote(data?.error ?? "Couldn't reach the server.");
      setPicks((data.picks as Omit<DinnerPick, "on">[]).map((p) => ({ ...p, on: true })));
      setNote(data.note ?? null);
    })();
    return () => {
      live = false;
    };
  }, [m.week]);
  const set = (day: string, patch: Partial<DinnerPick>) => setPicks((ps) => ps && ps.map((p) => (p.day === day ? { ...p, ...patch } : p)));
  const chosen = (picks ?? []).filter((p) => p.on);
  const [shop, setShop] = useState<{ days: string[]; day: string } | null>(null);
  const { addTasks } = useData();
  const save = async () => {
    setSaving(true);
    for (const p of chosen) {
      const existing = m.plan.find((x) => x.day === p.day && x.slot === "dinner");
      if (!existing) await m.setMeal(p.day, "dinner", { recipe_id: p.recipe_id });
    }
    // Offer a shopping trip before the first dinner, unless one is already on the list.
    const { count } = await supabaseBrowser()
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .in("status", ["todo", "doing"])
      .or("title.ilike.%grocer%,title.ilike.%shopping%list%");
    setSaving(false);
    const first = chosen.map((p) => p.day).sort()[0] ?? null;
    if (count === 0 && first && first >= m.today) {
      const days = shopDays(m.today, first);
      setShop({ days, day: days.at(-1)! });
    } else onClose();
  };
  const addTrip = async () => {
    if (!shop) return;
    setSaving(true);
    await addTasks(
      [{ title: "Go grocery shopping", area: "meals", priority: 2, duration_min: 45, plan_date: shop.day, start_at: null, due_at: null, notes: null }],
      { source: "meals" },
    );
    setSaving(false);
    onClose();
  };
  if (shop)
    return (
      <Sheet open onClose={onClose} title="Add a shopping trip?">
        <div className="space-y-3">
          <p>Dinners are planned. Want a &ldquo;Go grocery shopping&rdquo; task before the first one? Its 🛒 button opens the list.</p>
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Day</span>
            <select className="input" value={shop.day} onChange={(e) => setShop({ ...shop, day: e.target.value })}>
              {shop.days.map((d) => (
                <option key={d} value={d}>
                  {prettyDate(d, m.today)}
                </option>
              ))}
            </select>
          </label>
          <div className="flex gap-2">
            <button className="btn-ghost flex-1" onClick={onClose}>
              No thanks
            </button>
            <button className="btn-primary flex-[2]" onClick={addTrip} disabled={saving}>
              {saving ? "Adding…" : "Add the task"}
            </button>
          </div>
        </div>
      </Sheet>
    );
  return (
    <Sheet open onClose={onClose} title="Plan my week">
      <div className="space-y-3">
        <p className="text-sm text-stone-500">
          Claude suggests dinners for this week&apos;s open days from your saved recipes. It sees recipe names and ingredients, recent dinners and the fridge list. Nothing else.
        </p>
        {busy && <p className="py-4 text-center text-stone-500">Thinking…</p>}
        {note && <p className="text-sm text-stone-600 dark:text-stone-400">{note}</p>}
        {picks && picks.length > 0 && (
          <ul className="divide-y divide-stone-100 dark:divide-stone-800">
            {picks.map((p) => (
              <li key={p.day} className="flex flex-wrap items-center gap-2 py-2">
                <label className="flex min-h-11 w-32 items-center gap-2 font-medium">
                  <input type="checkbox" className="h-5 w-5 accent-amber-700" checked={p.on} onChange={(e) => set(p.day, { on: e.target.checked })} />
                  {prettyDate(p.day, m.today)}
                </label>
                <div className="min-w-0 flex-1">
                  <select
                    className="input"
                    aria-label={`Dinner for ${prettyDate(p.day, m.today)}`}
                    value={p.recipe_id}
                    onChange={(e) => set(p.day, { recipe_id: e.target.value, why: "" })}
                  >
                    {m.recipes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.title}
                      </option>
                    ))}
                  </select>
                  {p.why && <span className="mt-1 block text-xs text-stone-500">{p.why}</span>}
                </div>
              </li>
            ))}
          </ul>
        )}
        {picks && picks.length > 0 && (
          <button className="btn-primary w-full" disabled={saving || chosen.length === 0} onClick={save}>
            {saving ? "Saving…" : `Plan ${chosen.length} dinner${chosen.length === 1 ? "" : "s"}`}
          </button>
        )}
      </div>
    </Sheet>
  );
}

// ---- Groceries -----------------------------------------------------------------------------------

function GroceriesTab({ m }: { m: MealsApi }) {
  const [name, setName] = useState("");
  const [shopping, setShopping] = useState(false);
  const groups = groupByAisle(m.groceries);
  const checked = m.groceries.filter((g) => g.checked).length;
  const s = m.spend;
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <WeekNav m={m} />
        <div className="flex flex-wrap gap-2">
          {checked > 0 && (
            <button className="btn-ghost" onClick={m.grocery.clearChecked}>
              Clear {checked} checked
            </button>
          )}
          {m.groceries.length > 0 && (
            <button className="btn-primary" onClick={() => setShopping(true)}>
              🛒 Shopping mode
            </button>
          )}
        </div>
      </div>
      {shopping && <ShoppingMode m={m} onExit={() => setShopping(false)} />}

      {s && (
        <Link
          href="/money"
          className="card block p-3"
          aria-label={`${s.category} this month: ${usd(s.spent)}${s.budget ? ` of ${usd(s.budget)} budget` : ""}. Opens Money.`}
        >
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span>
              <span className="font-medium">{s.category}</span> this month
            </span>
            <span className="tnum">
              <span className="font-semibold">{usd(s.spent)}</span>
              {s.budget ? (
                <span className="text-stone-500"> of {usd(s.budget)}</span>
              ) : (
                <span className="text-stone-500"> · no budget set</span>
              )}
            </span>
          </div>
          {s.budget ? (
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800">
              <div
                className={`h-full rounded-full ${s.spent > s.budget ? "bg-red-600" : "bg-teal-600"}`}
                style={{ width: `${Math.min(100, (s.spent / s.budget) * 100)}%` }}
              />
            </div>
          ) : null}
          {s.budget && s.spent > s.budget ? (
            <p className="mt-1 text-xs text-red-700 dark:text-red-400">Over by {usd(s.spent - s.budget)}</p>
          ) : null}
        </Link>
      )}

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          const { name: n, qty } = parseIngredientLine(name);
          void m.grocery.add(n, qty);
          setName("");
        }}
      >
        <input
          className="input flex-1"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Add something: 2 lb apples, paper towels, dry erase markers…"
          aria-label="Add a grocery item"
          maxLength={200}
        />
        <button className="btn-primary" disabled={!name.trim()}>
          Add
        </button>
      </form>

      {m.skipped.length > 0 && <p className="text-sm text-stone-500">Left off (already in the fridge): {m.skipped.join(", ")}.</p>}

      {groups.length === 0 ? (
        <div className="card p-6 text-center text-stone-500">Plan some meals and the list fills itself in.</div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {groups.map(([aisle, items]) => (
            <section key={aisle} className="card p-3">
              <H2>{aisle}</H2>
              <ul className="mt-1">
                {items.map((g) => {
                  const from = g.from_recipe ? m.recipeMap.get(g.from_recipe)?.title : null;
                  return (
                    <li key={g.id} className="flex items-center gap-2">
                      <label className="flex min-h-11 flex-1 items-center gap-3">
                        <input
                          type="checkbox"
                          className="h-5 w-5 accent-amber-700"
                          checked={g.checked}
                          onChange={() => m.grocery.toggle(g)}
                        />
                        <span className={g.checked ? "text-stone-400 line-through" : ""}>
                          {g.name}
                          {g.qty && <span className="tnum ml-1 text-sm text-stone-500">{g.qty}</span>}
                          {from && <span className="block text-xs text-stone-500">{from}</span>}
                        </span>
                      </label>
                      <label className="relative flex h-11 w-9 shrink-0 items-center justify-center text-stone-400" title="Move to another section">
                        <span aria-hidden>⇄</span>
                        <select
                          className="absolute inset-0 cursor-pointer opacity-0"
                          aria-label={`Section for ${g.name}`}
                          value={aisleName(g.aisle)}
                          onChange={(e) => void m.grocery.move(g.id, e.target.value)}
                        >
                          {AISLES.map((a) => (
                            <option key={a} value={a}>
                              {a}
                            </option>
                          ))}
                        </select>
                      </label>
                      {(() => {
                        const on = m.staple.isStaple(g.name);
                        return (
                          <button
                            className={`h-11 w-9 shrink-0 ${on ? "text-amber-600" : "text-stone-400"}`}
                            aria-label={on ? `Stop buying ${g.name} as a staple` : `Make ${g.name} a staple`}
                            aria-pressed={on}
                            title={on ? "Staple: comes back on the list by itself" : "Make it a staple"}
                            onClick={() => void m.staple.toggle(g.name, g.checked)}
                          >
                            {on ? "★" : "☆"}
                          </button>
                        );
                      })()}
                      {!g.auto && (
                        <button
                          className="h-11 w-11 shrink-0 text-stone-400"
                          aria-label={`Remove ${g.name}`}
                          onClick={() => m.grocery.remove(g.id)}
                        >
                          ×
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
      <StaplesCard m={m} />
      <p className="text-xs text-stone-500">
        Sorted by store aisle: {AISLES.slice(0, 4).join(", ")}, and so on, then Household, Personal care, Office &amp; school, Pets and Misc. Tap ⇄ to move something; it goes there next time too. Tap ☆ to make something a staple.
      </p>
    </section>
  );
}

function StaplesCard({ m }: { m: MealsApi }) {
  const [name, setName] = useState("");
  return (
    <section className="card space-y-2 p-3" aria-label="Staples">
      <H2>Staples</H2>
      <p className="text-sm text-stone-500">
        Things you always buy. Once it&apos;s been long enough since you checked one off, it goes back on the list by itself.
      </p>
      {m.staples.length > 0 && (
        <ul className="divide-y divide-stone-100 dark:divide-stone-800">
          {m.staples.map((st) => (
            <li key={st.name_key} className="flex items-center gap-2 py-1">
              <span className="min-w-0 flex-1 truncate">{st.name}</span>
              <select
                className="input w-auto py-1 text-sm"
                aria-label={`How often for ${st.name}`}
                value={st.every_days}
                onChange={(e) => void m.staple.setEvery(st.name_key, Number(e.target.value))}
              >
                {STAPLE_EVERY.map((o) => (
                  <option key={o.days} value={o.days}>
                    {o.label}
                  </option>
                ))}
              </select>
              <button className="h-11 w-11 shrink-0 text-stone-400" aria-label={`Stop buying ${st.name} as a staple`} onClick={() => void m.staple.toggle(st.name)}>
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          const n = parseIngredientLine(name).name.trim();
          if (!n || m.staple.isStaple(n)) return setName("");
          setName("");
          await m.staple.toggle(n);
          await m.reload();
        }}
      >
        <input
          className="input flex-1"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="milk, eggs, paper towels…"
          aria-label="Add a staple"
          maxLength={200}
        />
        <button className="btn-outline" disabled={!name.trim()}>
          Add
        </button>
      </form>
    </section>
  );
}

// ---- What can I make? ------------------------------------------------------------------------------

type Suggestion = { saved: { recipe_id: string; why: string; missing: string[] }[]; idea: { title: string; why: string } | null };

function FridgeTab({ m, onOpen }: { m: MealsApi; onOpen: (r: Recipe) => void }) {
  const [text, setText] = useState("");
  const [ask, setAsk] = useState<{ busy: boolean; error: string | null; out: Suggestion | null }>({ busy: false, error: null, out: null });
  const [planned, setPlanned] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const matches = useMemo(
    () =>
      matchRecipes(
        m.recipes,
        m.pantry.map((p) => p.name),
      ).slice(0, 6),
    [m.recipes, m.pantry],
  );
  const tonight = m.plan.find((p) => p.day === m.today && p.slot === "dinner");

  const makeTonight = async (r: Recipe) => {
    await m.setMeal(m.today, "dinner", { recipe_id: r.id }, tonight?.id);
    setPlanned(r.title);
    setAdded(null);
  };
  const addMissing = async (title: string, missing: string[]) => {
    const n = await m.grocery.addMany(missing);
    setPlanned(null);
    setAdded(n ? `Added ${n} thing${n === 1 ? "" : "s"} for ${title} to the grocery list.` : `Everything for ${title} is already on the list.`);
  };
  const askClaude = async () => {
    setAsk({ busy: true, error: null, out: null });
    const res = await fetch("/api/meals/suggest", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ fridge: m.pantry.map((p) => p.name) }),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => null) : null;
    if (!res?.ok || !data) return setAsk({ busy: false, error: data?.error ?? "Couldn't reach the server.", out: null });
    setAsk({ busy: false, error: null, out: data as Suggestion });
  };

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section className="card space-y-3 p-4">
        <H2>In the fridge</H2>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim()) return;
            void m.fridge.add(text.split(/,|\n/));
            setText("");
          }}
        >
          <input
            className="input flex-1"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="eggs, spinach, chicken…"
            aria-label="Add what's in the fridge"
          />
          <button className="btn-primary" disabled={!text.trim()}>
            Add
          </button>
        </form>
        {m.pantry.length === 0 ? (
          <p className="text-sm text-stone-500">List what you have (commas are fine). It also leaves those things off the grocery list.</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {m.pantry.map((p) => (
              <li
                key={p.id}
                className="flex items-center rounded-full bg-amber-100 pl-3 text-amber-950 dark:bg-amber-950 dark:text-amber-100"
              >
                {p.name}
                <button
                  className="h-9 w-9 rounded-full opacity-60 hover:opacity-100"
                  aria-label={`Remove ${p.name}`}
                  onClick={() => m.fridge.remove(p.id)}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        {m.pantry.length > 0 && (
          <button className="btn-ghost text-sm" onClick={() => confirm("Clear the whole fridge list?") && void m.fridge.clear()}>
            Clear the list
          </button>
        )}
      </section>

      <section className="space-y-3">
        <div className="card p-4">
          <H2>From your recipes</H2>
          {matches.length === 0 ? (
            <p className="py-2 text-sm text-stone-500">
              {m.pantry.length ? "None of your saved recipes use these yet." : "Add what's in the fridge to see matches."}
            </p>
          ) : (
            <ul className="mt-1 divide-y divide-stone-100 dark:divide-stone-800">
              {matches.map((x) => (
                <li key={x.recipe.id} className="flex items-center gap-2 py-2">
                  <button className="min-w-0 flex-1 text-left" onClick={() => onOpen(x.recipe)}>
                    <span className="block font-medium">{x.recipe.title}</span>
                    <span className="block text-sm text-stone-500">
                      Have {x.have.length} of {x.have.length + x.missing.length}
                      {x.missing.length
                        ? ` · need ${x.missing.slice(0, 3).join(", ")}${x.missing.length > 3 ? "…" : ""}`
                        : " · nothing to buy"}
                    </span>
                  </button>
                  <div className="flex shrink-0 flex-col gap-1 sm:flex-row">
                    {x.missing.length > 0 && (
                      <button
                        className="btn-ghost text-sm"
                        aria-label={`Add what's missing for ${x.recipe.title} to the grocery list`}
                        onClick={() => addMissing(x.recipe.title, x.missing)}
                      >
                        🛒 Add missing
                      </button>
                    )}
                    <button className="btn-outline text-sm" onClick={() => makeTonight(x.recipe)}>
                      Make tonight
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card space-y-2 p-4">
          <div className="flex items-center justify-between gap-2">
            <H2>Ask Claude</H2>
            <button className="btn-primary" disabled={ask.busy || (m.pantry.length === 0 && m.recipes.length === 0)} onClick={askClaude}>
              {ask.busy ? "Thinking…" : "What can I make?"}
            </button>
          </div>
          <p className="text-xs text-stone-500">Claude sees the fridge list and your recipes&apos; names and ingredients. Nothing else.</p>
          {ask.error && <p className="text-sm text-red-700">{ask.error}</p>}
          {ask.out && (
            <ul className="space-y-2">
              {ask.out.saved.map((s) => {
                const r = m.recipeMap.get(s.recipe_id);
                if (!r) return null;
                return (
                  <li key={s.recipe_id} className="rounded-xl bg-stone-100 p-3 dark:bg-stone-800">
                    <div className="flex items-start gap-2">
                      <button className="min-w-0 flex-1 text-left" onClick={() => onOpen(r)}>
                        <span className="block font-medium">{r.title}</span>
                        <span className="block text-sm">{s.why}</span>
                        {s.missing.length > 0 && <span className="block text-sm text-stone-500">Need: {s.missing.join(", ")}</span>}
                      </button>
                      <div className="flex shrink-0 flex-col gap-1 sm:flex-row">
                        {s.missing.length > 0 && (
                          <button
                            className="btn-ghost text-sm"
                            aria-label={`Add what's missing for ${r.title} to the grocery list`}
                            onClick={() => addMissing(r.title, s.missing)}
                          >
                            🛒 Add missing
                          </button>
                        )}
                        <button className="btn-outline text-sm" onClick={() => makeTonight(r)}>
                          Make tonight
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
              {ask.out.idea && (
                <li className="rounded-xl border border-dashed border-stone-300 p-3 dark:border-stone-700">
                  <span className="block text-xs uppercase tracking-wide text-stone-500">A new idea</span>
                  <span className="block font-medium">{ask.out.idea.title}</span>
                  <span className="block text-sm">{ask.out.idea.why}</span>
                </li>
              )}
              {ask.out.saved.length === 0 && !ask.out.idea && (
                <li className="text-sm text-stone-500">No good fit. Try adding more of what you have.</li>
              )}
            </ul>
          )}
        </div>
        {planned && (
          <p role="status" className="text-sm text-stone-600 dark:text-stone-400">
            {planned} is tonight&apos;s dinner. It&apos;s on Today and the grocery list.
          </p>
        )}
        {added && (
          <p role="status" className="text-sm text-stone-600 dark:text-stone-400">
            {added}
          </p>
        )}
      </section>
    </div>
  );
}

// ---- Settings ------------------------------------------------------------------------------------

function SettingsSheet({ m, onClose }: { m: MealsApi; onClose: () => void }) {
  const [s, setS] = useState<MealSettings>(m.settings);
  const [error, setError] = useState<string | null>(null);
  return (
    <Sheet open onClose={onClose} title="Meal settings">
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <Field label="Dinner time">
            <input
              type="time"
              className="input"
              value={s.dinner_time}
              onChange={(e) => setS({ ...s, dinner_time: e.target.value || "18:00" })}
            />
          </Field>
          <Field label="Thaw reminder">
            <input
              type="time"
              className="input"
              value={s.thaw_time}
              onChange={(e) => setS({ ...s, thaw_time: e.target.value || "08:00" })}
            />
          </Field>
        </div>
        <p className="text-sm text-stone-500">Tonight&apos;s dinner shows on Today as a cooking block that ends at dinner time.</p>
        <Field label="Money category for groceries">
          <input
            className="input"
            value={s.grocery_category ?? ""}
            onChange={(e) => setS({ ...s, grocery_category: e.target.value })}
            placeholder="Groceries"
            maxLength={60}
          />
        </Field>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button
          className="btn-primary w-full"
          onClick={async () => {
            const err = await m.saveSettings({ ...s, grocery_category: s.grocery_category?.trim() || null });
            if (err) setError(err);
            else onClose();
          }}
        >
          Save
        </button>
      </div>
    </Sheet>
  );
}
