// Turning a spoken / shared quick-add into list items. Pure, so it's unit tested.

export type SectionRef = { id: string; title: string };

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Loose match: "grocery list" ~ "Groceries", "to buy" ~ "To buy:", "soon" ~ "To do Soon". */
function matchSection(spoken: string, sections: SectionRef[]): SectionRef | null {
  const want = norm(spoken).replace(/\b(my|the|list|lists)\b/g, " ").replace(/\s+/g, " ").trim();
  if (!want) return null;
  const exact = sections.find((s) => norm(s.title) === want);
  if (exact) return exact;
  const stem = (w: string) => w.slice(0, Math.max(4, Math.min(w.length, 5)));
  const wantWords = want.split(" ").filter((w) => w.length > 2);
  let best: SectionRef | null = null;
  let bestScore = 0;
  for (const s of sections) {
    const t = norm(s.title);
    const words = t.split(" ").filter((w) => w.length > 2);
    let score = 0;
    for (const w of wantWords) if (words.some((x) => stem(x) === stem(w) || x.startsWith(w) || w.startsWith(x))) score++;
    if (t.includes(want)) score += 2;
    if (score > bestScore) {
      best = s;
      bestScore = score;
    }
  }
  return best;
}

const SHOPPING = /grocer|buy|shop|food|store|target|costco|walmart/i;

/**
 * "add eggs and milk to groceries" -> { section: Groceries, items: ["Eggs", "Milk"] }
 * Without a recognizable section, everything goes to the first section.
 */
export function routeCapture(raw: string, sections: SectionRef[]): { section: SectionRef | null; items: string[] } {
  let text = raw.replace(/\s+/g, " ").trim().replace(/[.!]+$/, "");
  text = text.replace(/^(please\s+)?(add|put|remember( to)?|note)\s+/i, "");
  let section: SectionRef | null = null;
  const m = text.match(/^(.+?)\s+(?:to|on|onto|in|into|under)\s+(?:my\s+|the\s+)?([a-z][a-z0-9 ']{1,40}?)(?:\s+lists?)?$/i);
  if (m) {
    const hit = matchSection(m[2], sections);
    if (hit) {
      section = hit;
      text = m[1];
    }
  }
  section ??= sections[0] ?? null;
  // Shopping-type lists: "eggs, milk and bread" -> three items. Elsewhere only commas split.
  const splitter = section && SHOPPING.test(section.title) ? /\s*,\s*(?:and\s+)?|\s+and\s+/i : /\s*,\s*/;
  const items = text
    .split(splitter)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => s[0].toUpperCase() + s.slice(1))
    .slice(0, 25);
  return { section, items };
}
