// Meals: pure helpers shared by the page, the API routes and tests.
// Ingredients are kept as { name, qty, aisle } with qty as free text ("2 lb", "1 1/2 cups").
import { addDays, weekDates } from "./time";

export const AISLES = [
  "Produce",
  "Meat & seafood",
  "Dairy & eggs",
  "Bakery",
  "Deli",
  "Frozen",
  "Canned & jarred",
  "Pasta, rice & grains",
  "Baking & spices",
  "Condiments & oils",
  "Snacks & drinks",
  "Household",
  "Personal care",
  "Office & school",
  "Pets",
  "Misc",
] as const;
export type Aisle = (typeof AISLES)[number];

export const SLOTS = ["breakfast", "lunch", "dinner"] as const;
export type Slot = (typeof SLOTS)[number];

export type Ingredient = { name: string; qty: string; aisle: string };
export type Recipe = {
  id: string;
  title: string;
  source_url: string | null;
  ingredients: Ingredient[];
  steps: string | null;
  tags: string[];
  rating: number | null;
  notes: string | null;
  servings: number | null;
  prep_min: number | null;
  cook_min: number | null;
  thaw: string | null;
};
export type PlanEntry = { id: string; day: string; slot: Slot; recipe_id: string | null; custom: string | null };
export type GroceryItem = {
  id: string;
  name: string;
  qty: string | null;
  aisle: string;
  from_recipe: string | null;
  auto: boolean;
  checked: boolean;
  week_of: string;
};
export type MealSettings = { dinner_time: string; thaw_time: string; grocery_category: string | null };

export const mondayOf = (date: string) => weekDates(date)[0];

// ---- Aisles ----------------------------------------------------------------------------------------

// First match wins, so more specific words come first ("chicken broth" is canned, not meat).
const AISLE_WORDS: [Aisle, RegExp][] = [
  // Not food: checked first so "dog food" isn't meat and "dry erase marker" isn't anything else.
  ["Pets", /\b(dog|cat|puppy|kitten|pet)s?\b.*\b(food|treats?|litter|toys?|chews?|bones?|shampoo|bags)\b|\b(kibble|cat litter|litter|flea|heartworm|poop bags|rawhide|bully sticks?)\b/],
  [
    "Office & school",
    /\b(dry[- ]erase|markers?|sharpies?|highlighters?|pens?|pencils?|crayons?|notebooks?|printer|paper clips?|post-?its?|sticky notes|scotch tape|packing tape|envelopes?|stamps|folders?|binders?|staples?|glue sticks?|index cards|whiteboard|erasers?|scissors)\b/,
  ],
  [
    "Personal care",
    /\b(shampoo|conditioner|body wash|soap bars?|bar soap|hand soap|deodorant|toothpaste|toothbrush(es)?|floss|mouthwash|razors?|shaving|lotion|sunscreen|chapstick|lip balm|tampons|pads|cotton (balls|swabs)|q-?tips|contacts? solution|vitamins?|ibuprofen|advil|tylenol|aspirin|allergy|claritin|zyrtec|band-?aids?|bandages|cough drops|medicine)\b/,
  ],
  [
    "Household",
    /\b(paper towels?|toilet paper|tp|tissues?|kleenex|foil|aluminum foil|plastic wrap|parchment|trash bags|garbage bags|ziploc|zip ?lock|storage bags|sandwich bags|dish soap|dishwasher|detergent|laundry|dryer sheets|fabric softener|bleach|cleaner|lysol|clorox|wipes|sponges?|napkins|paper plates|plastic cups|batteries|light ?bulbs?|candles?|air filters?|lighter|matches)\b/,
  ],
  [
    "Canned & jarred",
    /\b(broth|stock|bouillon|canned|tomato (sauce|paste)|crushed tomatoes|diced tomatoes|(?<!green )beans|chickpeas|coconut milk|salsa|marinara|pasta sauce|tuna|olives|pickles?)\b/,
  ],
  ["Frozen", /\b(frozen|ice cream|tater tots)\b/],
  [
    "Baking & spices",
    /\b(flour(?!\s+tortilla)|sugar|baking (soda|powder)|yeast|vanilla|cinnamon|cumin|paprika|chili powder|oregano|thyme|dried|salt|black pepper|ground pepper|peppercorns|red pepper flakes|garlic powder|onion powder|cayenne|nutmeg|spices?|seasoning|cocoa|chocolate chips|cornstarch|bay lea)/,
  ],
  [
    "Condiments & oils",
    /\b(oil|vinegar|ketchup|mustard|mayo(nnaise)?|soy sauce|hot sauce|sriracha|honey|maple syrup|dressing|bbq sauce|worcestershire|peanut butter|jam|jelly)\b/,
  ],
  ["Snacks & drinks", /\b(chips|crackers|soda|coffee|tea|beer|wine|seltzer|pretzels|popcorn)\b/],
  ["Meat & seafood", /\b(chicken|beef|steak|pork|turkey|bacon|sausage|ham|lamb|shrimp|salmon|fish|cod|tilapia|chorizo|brisket|ribs)\b/],
  [
    "Dairy & eggs",
    /\b(milk|cheese|cheddar|mozzarella|parmesan|butter|cream|yogurt|eggs?|sour cream|half[- ]and[- ]half|cottage|feta|ricotta)\b/,
  ],
  ["Bakery", /\b(bread|buns?|rolls?|tortillas?|bagels?|pita|naan|croissants?|baguette)\b/],
  ["Deli", /\b(deli|salami|prosciutto|hummus)\b/],
  [
    "Pasta, rice & grains",
    /\b(pasta|spaghetti|penne|macaroni|noodles?|rice|quinoa|oats|oatmeal|couscous|lasagna|cereal|breadcrumbs|panko)\b/,
  ],
  [
    "Produce",
    /\b(apples?|bananas?|lemons?|limes?|oranges?|berries|strawberr\w*|blueberr\w*|avocados?|tomato(es)?|onions?|garlic|shallots?|potato(es)?|carrots?|celery|lettuce|spinach|kale|cabbage|broccoli|cauliflower|peppers?|jalape\w*|zucchini|squash|cucumbers?|mushrooms?|cilantro|parsley|basil|mint|ginger|scallions?|green onions?|corn|peas|green beans|asparagus|herbs?)\b/,
  ],
];

export function aisleOf(name: string): Aisle {
  const n = name.toLowerCase();
  for (const [aisle, re] of AISLE_WORDS) if (re.test(n)) return aisle;
  return "Misc";
}

/** Lists saved before "Misc" called it "Other". */
export const aisleName = (a: string) => (a === "Other" ? "Misc" : a);

// ---- Quantities --------------------------------------------------------------------------------

const UNICODE_FRAC: Record<string, string> = { "½": "1/2", "⅓": "1/3", "⅔": "2/3", "¼": "1/4", "¾": "3/4", "⅛": "1/8" };
const UNIT_ALIASES: Record<string, string> = {
  tablespoon: "tbsp",
  tablespoons: "tbsp",
  tbsp: "tbsp",
  tbs: "tbsp",
  T: "tbsp",
  teaspoon: "tsp",
  teaspoons: "tsp",
  tsp: "tsp",
  t: "tsp",
  cup: "cup",
  cups: "cup",
  c: "cup",
  pound: "lb",
  pounds: "lb",
  lb: "lb",
  lbs: "lb",
  ounce: "oz",
  ounces: "oz",
  oz: "oz",
  gram: "g",
  grams: "g",
  g: "g",
  kg: "kg",
  can: "can",
  cans: "can",
  clove: "clove",
  cloves: "clove",
  pinch: "pinch",
  package: "package",
  packages: "package",
  pkg: "package",
  bunch: "bunch",
  bunches: "bunch",
  slice: "slice",
  slices: "slice",
  jar: "jar",
  jars: "jar",
  stick: "stick",
  sticks: "stick",
  head: "head",
  heads: "head",
  large: "",
  medium: "",
  small: "",
  whole: "",
};

function toNumber(s: string): number | null {
  const t = s.trim();
  let m = t.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (m) return Number(m[1]) + Number(m[2]) / Number(m[3]);
  m = t.match(/^(\d+)\/(\d+)$/);
  if (m) return Number(m[1]) / Number(m[2]);
  if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
  return null;
}

/** "1 1/2 cups" → { n: 1.5, unit: "cup" }; "a pinch" → { n: null, unit: "" }. */
export function parseQty(raw: string): { n: number | null; unit: string } {
  let s = (raw || "").trim();
  for (const [k, v] of Object.entries(UNICODE_FRAC)) s = s.replace(new RegExp(`(\\d)?\\s*${k}`, "g"), (_, d) => (d ? `${d} ${v}` : v));
  const m = s.match(/^(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)\s*(.*)$/);
  if (!m) return { n: null, unit: s };
  const n = toNumber(m[1]);
  const rest = m[2].trim().replace(/\.$/, "");
  const unit = rest in UNIT_ALIASES ? UNIT_ALIASES[rest] : (UNIT_ALIASES[rest.toLowerCase()] ?? rest.toLowerCase());
  return { n, unit };
}

/** 1.5 → "1 1/2", 0.25 → "1/4", 2.4 → "2.4". */
export function formatNumber(n: number): string {
  const whole = Math.floor(n + 1e-9);
  const frac = n - whole;
  const fracs: [number, string][] = [
    [0, ""],
    [1 / 8, "1/8"],
    [1 / 4, "1/4"],
    [1 / 3, "1/3"],
    [1 / 2, "1/2"],
    [2 / 3, "2/3"],
    [3 / 4, "3/4"],
    [1, ""],
  ];
  for (const [v, s] of fracs) {
    if (Math.abs(frac - v) < 0.02) {
      const w = v === 1 ? whole + 1 : whole;
      return s ? (w ? `${w} ${s}` : s) : String(w);
    }
  }
  return String(Math.round(n * 100) / 100);
}

const plural = (unit: string, n: number) =>
  n > 1 && ["cup", "can", "clove", "package", "bunch", "slice", "jar", "stick", "head"].includes(unit) ? `${unit}s` : unit;

/** Add up quantities that share a unit; anything that can't be added is listed after a "+". */
export function mergeQty(qtys: string[]): string {
  const sums = new Map<string, number>();
  const extras: string[] = [];
  for (const q of qtys.map((x) => (x || "").trim()).filter(Boolean)) {
    const { n, unit } = parseQty(q);
    if (n === null) {
      if (!extras.includes(q)) extras.push(q);
      continue;
    }
    sums.set(unit, (sums.get(unit) ?? 0) + n);
  }
  const parts = [...sums].map(([unit, n]) => [formatNumber(n), plural(unit, n)].filter(Boolean).join(" "));
  return [...parts, ...extras].join(" + ");
}

// ---- Names -------------------------------------------------------------------------------------

/** For matching duplicates: "Yellow Onions" and "yellow onion" are the same thing. */
export function normName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\(.*?\)/g, "")
    .replace(/,.*$/, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\b(fresh|chopped|diced|minced|sliced|large|medium|small|boneless|skinless|ripe|optional)\b/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/(tomato|potato)es$/, "$1")
    .replace(/([^s])s$/, "$1");
}

/** Split a recipe line like "2 cups shredded cheddar" into qty and name. */
export function parseIngredientLine(line: string): Ingredient {
  let s = line
    .replace(/\s+/g, " ")
    .replace(/^[-•*▢☐□]\s*/, "")
    .trim();
  for (const [k, v] of Object.entries(UNICODE_FRAC))
    s = s.replace(new RegExp(`(\\d)?\\s*${k}`, "g"), (_, d) => (d ? `${d} ${v} ` : `${v} `));
  s = s.replace(/\s+/g, " ").trim();
  const m = s.match(/^((?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)(?:\s*(?:-|to)\s*\d+(?:\.\d+)?)?)\s*(\(.*?\)\s*)?(\S+)?\s*(.*)$/);
  if (!m) return { name: s, qty: "", aisle: aisleOf(s) };
  const [, num, paren, maybeUnit = "", rest] = m;
  const unitKey = maybeUnit.replace(/\.$/, "");
  const isUnit = unitKey in UNIT_ALIASES || unitKey.toLowerCase() in UNIT_ALIASES;
  const qty = [num, paren?.trim(), isUnit ? maybeUnit : ""].filter(Boolean).join(" ");
  const name = (isUnit ? rest : `${maybeUnit} ${rest}`).replace(/^of\s+/, "").trim();
  return { name: name || s, qty, aisle: aisleOf(name || s) };
}

// ---- Thawing -----------------------------------------------------------------------------------

const FROZEN =
  /\b(chicken|ground beef|ground turkey|ground pork|beef|steak|pork|turkey|shrimp|salmon|fish|cod|tilapia|sausage)\b(?!\s*(broth|stock|bouillon|seasoning))/;

/** The usually-frozen meat a recipe needs thawed ("chicken"), or null. */
export function thawFor(ingredients: Pick<Ingredient, "name">[]): string | null {
  for (const i of ingredients) {
    const m = i.name.toLowerCase().match(FROZEN);
    if (m) return m[1];
  }
  return null;
}

// ---- Groceries ---------------------------------------------------------------------------------

export type GroceryDraft = { name: string; qty: string | null; aisle: string; from_recipe: string | null };

const STAPLES = new Set(["salt", "pepper", "black pepper", "salt and pepper", "water", "ice", "kosher salt"]);

/**
 * The week's grocery list from its meal plan: every ingredient of every planned recipe, with
 * duplicates merged (quantities added up where the units match), staples and fridge items left off.
 */
export function buildGroceries(
  plan: PlanEntry[],
  recipes: Map<string, Recipe>,
  have: string[] = [],
): { items: GroceryDraft[]; skipped: string[] } {
  const haveSet = new Set(have.map(normName));
  const merged = new Map<string, { name: string; qtys: string[]; aisle: string; from: string }>();
  const skipped = new Set<string>();
  for (const p of plan) {
    const r = p.recipe_id ? recipes.get(p.recipe_id) : undefined;
    if (!r) continue;
    for (const ing of r.ingredients) {
      const key = normName(ing.name);
      if (!key || STAPLES.has(key)) continue;
      if (haveSet.has(key)) {
        skipped.add(ing.name.trim());
        continue;
      }
      const cur = merged.get(key);
      if (cur) cur.qtys.push(ing.qty);
      else
        merged.set(key, {
          name: ing.name.trim(),
          qtys: [ing.qty],
          aisle: AISLES.includes(ing.aisle as Aisle) ? ing.aisle : aisleOf(ing.name),
          from: r.id,
        });
    }
  }
  const items = [...merged.values()].map((m) => ({ name: m.name, qty: mergeQty(m.qtys) || null, aisle: m.aisle, from_recipe: m.from }));
  return { items: sortByAisle(items), skipped: [...skipped] };
}

export function sortByAisle<T extends { aisle: string; name: string }>(items: T[]): T[] {
  const order = (a: string) => {
    const i = AISLES.indexOf(aisleName(a) as Aisle);
    return i < 0 ? AISLES.length : i;
  };
  return [...items].sort((a, b) => order(a.aisle) - order(b.aisle) || a.name.localeCompare(b.name));
}

/** Groups in store order, for the list. */
export function groupByAisle<T extends { aisle: string; name: string }>(items: T[]): [string, T[]][] {
  const out = new Map<string, T[]>();
  for (const i of sortByAisle(items)) out.set(aisleName(i.aisle), [...(out.get(aisleName(i.aisle)) ?? []), i]);
  return [...out];
}

// ---- What can I make? --------------------------------------------------------------------------

export type Match = { recipe: Recipe; have: string[]; missing: string[] };

/** Saved recipes ranked by how much of them is already in the fridge (staples don't count). */
export function matchRecipes(recipes: Recipe[], fridge: string[]): Match[] {
  const f = fridge.map(normName).filter(Boolean);
  const inFridge = (n: string) => f.some((x) => x === n || n.includes(x) || x.includes(n));
  return recipes
    .map((recipe) => {
      const names = recipe.ingredients
        .map((i) => i.name.trim())
        .filter((n) => n && !STAPLES.has(normName(n)) && aisleOf(n) !== "Baking & spices" && aisleOf(n) !== "Condiments & oils");
      const have = names.filter((n) => inFridge(normName(n)));
      return { recipe, have, missing: names.filter((n) => !have.includes(n)) };
    })
    .filter((m) => m.have.length > 0)
    .sort(
      (a, b) =>
        b.have.length / (b.have.length + b.missing.length) - a.have.length / (a.have.length + a.missing.length) ||
        a.missing.length - b.missing.length,
    );
}

// ---- Importing a recipe page ------------------------------------------------------------------

export type RecipeDraft = {
  title: string;
  ingredients: Ingredient[];
  steps: string;
  servings: number | null;
  prep_min: number | null;
  cook_min: number | null;
  tags: string[];
};

/** "PT1H30M" → 90. */
export function isoMinutes(s: unknown): number | null {
  if (typeof s !== "string") return null;
  const m = s.match(/^P(?:\d+D)?T?(?:(\d+)H)?(?:(\d+)M)?/i);
  if (!m || (!m[1] && !m[2])) return null;
  return Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0);
}

const decode = (s: string) =>
  s
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/\s+/g, " ")
    .trim();

function findRecipeNode(node: unknown): Record<string, unknown> | null {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const n of node) {
      const f = findRecipeNode(n);
      if (f) return f;
    }
    return null;
  }
  const o = node as Record<string, unknown>;
  const type = o["@type"];
  if (type === "Recipe" || (Array.isArray(type) && type.includes("Recipe"))) return o;
  return findRecipeNode(o["@graph"]) ?? findRecipeNode(o.mainEntity);
}

function stepsOf(x: unknown): string[] {
  if (typeof x === "string") return [decode(x)];
  if (Array.isArray(x)) return x.flatMap(stepsOf);
  if (x && typeof x === "object") {
    const o = x as Record<string, unknown>;
    if (o.itemListElement) return stepsOf(o.itemListElement);
    if (typeof o.text === "string") return [decode(o.text)];
  }
  return [];
}

/** A recipe's schema.org data (most recipe sites have it), or null. */
export function recipeFromJsonLd(html: string): RecipeDraft | null {
  const blocks = html.match(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi) ?? [];
  for (const b of blocks) {
    const json = b.replace(/^<script[^>]*>/i, "").replace(/<\/script>$/i, "");
    let data: unknown;
    try {
      data = JSON.parse(json);
    } catch {
      continue;
    }
    const r = findRecipeNode(data);
    if (!r) continue;
    const lines = (Array.isArray(r.recipeIngredient) ? r.recipeIngredient : [])
      .filter((l): l is string => typeof l === "string")
      .map(decode);
    if (!lines.length) continue;
    const yieldN = Number(String(Array.isArray(r.recipeYield) ? r.recipeYield[0] : (r.recipeYield ?? "")).match(/\d+/)?.[0]);
    return {
      title: decode(String(r.name ?? "")).slice(0, 200) || "Recipe",
      ingredients: lines.map(parseIngredientLine),
      steps: stepsOf(r.recipeInstructions)
        .filter(Boolean)
        .map((s, i) => `${i + 1}. ${s}`)
        .join("\n"),
      servings: Number.isFinite(yieldN) && yieldN > 0 && yieldN <= 100 ? yieldN : null,
      prep_min: isoMinutes(r.prepTime),
      cook_min:
        isoMinutes(r.cookTime) ??
        (isoMinutes(r.totalTime) !== null ? Math.max(0, isoMinutes(r.totalTime)! - (isoMinutes(r.prepTime) ?? 0)) : null),
      tags: [],
    };
  }
  return null;
}

/** Readable text of a page, for Claude when there's no recipe data. */
export function htmlToText(html: string, max = 30_000): string {
  return decode(
    html.replace(/<(script|style|noscript|svg|nav|footer|header)[\s\S]*?<\/\1>/gi, " ").replace(/<(br|p|li|h\d|div|tr)[^>]*>/gi, "\n"),
  ).slice(0, max);
}

// ---- Staples -------------------------------------------------------------------------------------

export type Staple = { name_key: string; name: string; every_days: number; last_bought: string | null };
export const STAPLE_EVERY: { days: number; label: string }[] = [
  { days: 7, label: "Weekly" },
  { days: 14, label: "Every 2 weeks" },
  { days: 30, label: "Monthly" },
];

/** Staples that should go back on the list today: not on it (unchecked) already, and bought long enough ago (or never). */
export function dueStaples(staples: Staple[], onList: string[], today: string): Staple[] {
  const on = new Set(onList.map(normName));
  return staples.filter((s) => {
    if (on.has(s.name_key)) return false;
    if (!s.last_bought) return true;
    const days = Math.round((Date.parse(today + "T12:00:00Z") - Date.parse(s.last_bought + "T12:00:00Z")) / 86_400_000);
    return days >= s.every_days;
  });
}

/** Days you could shop before the first planned dinner: today up to the day before it (at most a week). The last one is the default. */
export function shopDays(today: string, firstDinner: string | null): string[] {
  const out = [today];
  if (!firstDinner) return out;
  for (let d = addDays(today, 1); d < firstDinner && out.length < 7; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Stars after a 👍 (at least 4) or 👎 (at most 2) on last night's dinner. */
export function rateAfterDinner(rating: number | null, liked: boolean): number {
  return liked ? Math.max(rating ?? 0, 4) : Math.min(rating ?? 5, 2);
}
