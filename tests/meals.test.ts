import { describe, expect, it } from "vitest";
import {
  aisleOf,
  shopDays,
  rateAfterDinner,
  buildGroceries,
  dueStaples,
  formatNumber,
  groupByAisle,
  isoMinutes,
  matchRecipes,
  mergeQty,
  normName,
  parseIngredientLine,
  parseQty,
  recipeFromJsonLd,
  thawFor,
  type Recipe,
} from "@/lib/meals";

const recipe = (id: string, title: string, ings: [string, string][], extra: Partial<Recipe> = {}): Recipe => ({
  id,
  title,
  source_url: null,
  ingredients: ings.map(([qty, name]) => ({ qty, name, aisle: aisleOf(name) })),
  steps: null,
  tags: [],
  rating: null,
  notes: null,
  servings: null,
  prep_min: null,
  cook_min: null,
  thaw: null,
  ...extra,
});

describe("aisles", () => {
  it("sorts common ingredients into store aisles", () => {
    expect(aisleOf("yellow onion")).toBe("Produce");
    expect(aisleOf("red bell pepper")).toBe("Produce");
    expect(aisleOf("black pepper")).toBe("Baking & spices");
    expect(aisleOf("chicken broth")).toBe("Canned & jarred");
    expect(aisleOf("boneless chicken thighs")).toBe("Meat & seafood");
    expect(aisleOf("green beans")).toBe("Produce");
    expect(aisleOf("black beans")).toBe("Canned & jarred");
    expect(aisleOf("peanut butter")).toBe("Condiments & oils");
    expect(aisleOf("shredded cheddar")).toBe("Dairy & eggs");
    expect(aisleOf("flour tortillas")).toBe("Bakery");
    expect(aisleOf("corn tortillas")).toBe("Bakery");
    expect(aisleOf("something odd")).toBe("Misc");
    expect(aisleOf("Dry erase board")).toBe("Office & school");
    expect(aisleOf("dry erase markers")).toBe("Office & school");
    expect(aisleOf("dog food")).toBe("Pets");
    expect(aisleOf("cat litter")).toBe("Pets");
    expect(aisleOf("hot dog buns")).toBe("Bakery");
    expect(aisleOf("toothpaste")).toBe("Personal care");
    expect(aisleOf("paper towels")).toBe("Household");
    expect(aisleOf("AA batteries")).toBe("Household");
    expect(aisleOf("ketchup")).toBe("Condiments & oils");
    expect(aisleOf("penne")).toBe("Pasta, rice & grains");
  });
});

describe("quantities", () => {
  it("parses and adds up", () => {
    expect(parseQty("1 1/2 cups")).toEqual({ n: 1.5, unit: "cup" });
    expect(parseQty("½ tsp")).toEqual({ n: 0.5, unit: "tsp" });
    expect(parseQty("2 lbs")).toEqual({ n: 2, unit: "lb" });
    expect(formatNumber(1.5)).toBe("1 1/2");
    expect(formatNumber(0.25)).toBe("1/4");
    expect(formatNumber(2)).toBe("2");
    expect(mergeQty(["1 lb", "1/2 lb"])).toBe("1 1/2 lb");
    expect(mergeQty(["1 cup", "1 cup"])).toBe("2 cups");
    expect(mergeQty(["2", "1"])).toBe("3");
    expect(mergeQty(["1 lb", "8 oz"])).toBe("1 lb + 8 oz");
    expect(mergeQty(["to taste", "1 tsp"])).toBe("1 tsp + to taste");
    expect(mergeQty(["", ""])).toBe("");
  });

  it("splits a recipe line into qty and name", () => {
    expect(parseIngredientLine("2 cups shredded cheddar cheese")).toMatchObject({
      qty: "2 cups",
      name: "shredded cheddar cheese",
      aisle: "Dairy & eggs",
    });
    expect(parseIngredientLine("1½ lb boneless chicken thighs")).toMatchObject({ qty: "1 1/2 lb", name: "boneless chicken thighs" });
    expect(parseIngredientLine("3 cloves garlic, minced")).toMatchObject({ qty: "3 cloves", name: "garlic, minced" });
    expect(parseIngredientLine("1 (15 oz) can black beans")).toMatchObject({ qty: "1 (15 oz) can", name: "black beans" });
    expect(parseIngredientLine("2 limes")).toMatchObject({ qty: "2", name: "limes" });
    expect(parseIngredientLine("Salt to taste")).toMatchObject({ qty: "", name: "Salt to taste" });
  });

  it("matches names that differ only in form", () => {
    expect(normName("Yellow Onions")).toBe(normName("yellow onion"));
    expect(normName("garlic, minced")).toBe("garlic");
    expect(normName("Tomatoes (ripe)")).toBe("tomato");
  });
});

describe("groceries", () => {
  const tacos = recipe("t", "Tacos", [
    ["1 lb", "chicken thighs"],
    ["1", "yellow onion"],
    ["8", "corn tortillas"],
    ["1 tsp", "salt"],
    ["1 cup", "shredded cheddar"],
  ]);
  const chili = recipe("c", "Chili", [
    ["1 lb", "ground beef"],
    ["2", "yellow onions"],
    ["1 can", "black beans"],
    ["1 cup", "shredded cheddar"],
  ]);
  const plan = [
    { id: "1", day: "2026-12-14", slot: "dinner" as const, recipe_id: "t", custom: null },
    { id: "2", day: "2026-12-16", slot: "dinner" as const, recipe_id: "c", custom: null },
    { id: "3", day: "2026-12-17", slot: "dinner" as const, recipe_id: null, custom: "Leftovers" },
  ];
  const recipes = new Map([tacos, chili].map((r) => [r.id, r]));

  it("merges duplicates, skips staples and what's in the fridge, and groups by aisle", () => {
    const { items, skipped } = buildGroceries(plan, recipes, ["Corn tortillas"]);
    const by = Object.fromEntries(items.map((i) => [i.name, i.qty]));
    expect(by["yellow onion"]).toBe("3");
    expect(by["shredded cheddar"]).toBe("2 cups");
    expect(by).not.toHaveProperty("salt");
    expect(by).not.toHaveProperty("corn tortillas");
    expect(skipped).toEqual(["corn tortillas"]);
    expect(groupByAisle(items).map(([a]) => a)).toEqual(["Produce", "Meat & seafood", "Dairy & eggs", "Canned & jarred"]);
  });
});

describe("thaw + what can I make", () => {
  it("knows which meat needs thawing", () => {
    expect(thawFor([{ name: "chicken broth" }, { name: "chicken thighs" }])).toBe("chicken");
    expect(thawFor([{ name: "ground beef" }])).toBe("ground beef");
    expect(thawFor([{ name: "chicken stock" }, { name: "rice" }])).toBeNull();
  });

  it("ranks saved recipes by what's in the fridge", () => {
    const a = recipe("a", "Omelet", [
      ["3", "eggs"],
      ["1/4 cup", "shredded cheddar"],
      ["1 tbsp", "butter"],
      ["", "salt"],
    ]);
    const b = recipe("b", "Stir fry", [
      ["1 lb", "chicken breast"],
      ["1", "broccoli"],
      ["2 tbsp", "soy sauce"],
      ["1 cup", "rice"],
    ]);
    const c = recipe("c", "Pasta", [
      ["1 lb", "spaghetti"],
      ["1 jar", "marinara"],
    ]);
    const m = matchRecipes([a, b, c], ["eggs", "cheddar", "Butter", "broccoli"]);
    expect(m.map((x) => x.recipe.id)).toEqual(["a", "b"]);
    expect(m[0].missing).toEqual([]);
    expect(m[1].missing).toEqual(["chicken breast", "rice"]);
  });
});

describe("recipe pages", () => {
  it("reads schema.org recipe data", () => {
    const html = `<html><head><script type="application/ld+json">${JSON.stringify({
      "@context": "https://schema.org",
      "@graph": [
        { "@type": "WebPage", name: "x" },
        {
          "@type": ["Recipe"],
          name: "Sheet Pan Chicken &amp; Veggies",
          recipeYield: ["4", "4 servings"],
          prepTime: "PT15M",
          totalTime: "PT45M",
          recipeIngredient: ["1 1/2 lb chicken thighs", "2 cups broccoli florets"],
          recipeInstructions: [
            { "@type": "HowToStep", text: "Heat oven to 425." },
            { "@type": "HowToStep", text: "Roast 30 minutes." },
          ],
        },
      ],
    })}</script></head></html>`;
    const r = recipeFromJsonLd(html)!;
    expect(r.title).toBe("Sheet Pan Chicken & Veggies");
    expect(r.servings).toBe(4);
    expect([r.prep_min, r.cook_min]).toEqual([15, 30]);
    expect(r.ingredients[0]).toMatchObject({ qty: "1 1/2 lb", name: "chicken thighs" });
    expect(r.steps).toBe("1. Heat oven to 425.\n2. Roast 30 minutes.");
    expect(recipeFromJsonLd("<html>no data</html>")).toBeNull();
    expect(isoMinutes("PT1H10M")).toBe(70);
  });
});

describe("Misc section", () => {
  it("shows lists saved as Other under Misc, last", () => {
    const g = groupByAisle([
      { name: "thing", aisle: "Other" },
      { name: "widget", aisle: "Misc" },
      { name: "apples", aisle: "Produce" },
    ]);
    expect(g.map(([a, items]) => [a, items.length])).toEqual([["Produce", 1], ["Misc", 2]]);
  });
});

describe("dueStaples", () => {
  const st = (name: string, every_days: number, last_bought: string | null) => ({ name_key: normName(name), name, every_days, last_bought });
  it("adds never-bought staples that aren't on the list", () => {
    expect(dueStaples([st("Milk", 7, null)], [], "2026-12-18").map((s) => s.name)).toEqual(["Milk"]);
  });
  it("skips staples already on the list", () => {
    expect(dueStaples([st("Eggs", 7, null)], ["eggs"], "2026-12-18")).toEqual([]);
  });
  it("waits until enough days have passed", () => {
    const s = [st("Milk", 7, "2026-12-12"), st("Paper towels", 14, "2026-12-10"), st("Coffee", 30, "2026-11-18")];
    expect(dueStaples(s, [], "2026-12-18").map((x) => x.name)).toEqual(["Coffee"]);
    expect(dueStaples(s, [], "2026-12-19").map((x) => x.name)).toEqual(["Milk", "Coffee"]);
  });
});

describe("shopDays", () => {
  it("runs from today to the day before the first dinner", () => {
    expect(shopDays("2026-12-18", "2026-12-21")).toEqual(["2026-12-18", "2026-12-19", "2026-12-20"]);
    expect(shopDays("2026-12-18", "2026-12-18")).toEqual(["2026-12-18"]);
    expect(shopDays("2026-12-18", null)).toEqual(["2026-12-18"]);
    expect(shopDays("2026-12-01", "2026-12-30")).toHaveLength(7);
  });
});

describe("rateAfterDinner", () => {
  it("👍 lifts to 4 and keeps 5, 👎 drops to 2 and keeps 1", () => {
    expect(rateAfterDinner(null, true)).toBe(4);
    expect(rateAfterDinner(5, true)).toBe(5);
    expect(rateAfterDinner(2, true)).toBe(4);
    expect(rateAfterDinner(null, false)).toBe(2);
    expect(rateAfterDinner(1, false)).toBe(1);
    expect(rateAfterDinner(5, false)).toBe(2);
  });
});
