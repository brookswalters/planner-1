// Lists: color palette + the Apple Notes import parser. Pure functions (unit tested).

export const LIST_COLORS = {
  blue: { label: "Blue", band: "bg-blue-500", soft: "bg-blue-50 dark:bg-blue-950/50", text: "text-blue-700 dark:text-blue-300", ring: "border-blue-500" },
  pink: { label: "Pink", band: "bg-pink-500", soft: "bg-pink-50 dark:bg-pink-950/50", text: "text-pink-700 dark:text-pink-300", ring: "border-pink-500" },
  purple: { label: "Purple", band: "bg-violet-500", soft: "bg-violet-50 dark:bg-violet-950/50", text: "text-violet-700 dark:text-violet-300", ring: "border-violet-500" },
  green: { label: "Green", band: "bg-green-500", soft: "bg-green-50 dark:bg-green-950/50", text: "text-green-700 dark:text-green-300", ring: "border-green-500" },
  teal: { label: "Teal", band: "bg-teal-500", soft: "bg-teal-50 dark:bg-teal-950/50", text: "text-teal-700 dark:text-teal-300", ring: "border-teal-500" },
  orange: { label: "Orange", band: "bg-orange-500", soft: "bg-orange-50 dark:bg-orange-950/50", text: "text-orange-700 dark:text-orange-300", ring: "border-orange-500" },
  yellow: { label: "Yellow", band: "bg-amber-400", soft: "bg-amber-50 dark:bg-amber-950/50", text: "text-amber-700 dark:text-amber-300", ring: "border-amber-400" },
  red: { label: "Red", band: "bg-rose-500", soft: "bg-rose-50 dark:bg-rose-950/50", text: "text-rose-700 dark:text-rose-300", ring: "border-rose-500" },
} as const;
export type ListColor = keyof typeof LIST_COLORS;
export const COLOR_ORDER = Object.keys(LIST_COLORS) as ListColor[];

export function colorOf(c: string | null | undefined) {
  return LIST_COLORS[(c as ListColor) in LIST_COLORS ? (c as ListColor) : "blue"];
}

/** A sensible color for a section name, else the next unused one. */
export function guessColor(title: string, used: string[] = []): ListColor {
  const t = title.toLowerCase();
  const rules: [RegExp, ListColor][] = [
    [/grocer|shopping/, "green"],
    [/food|meal|cook|recipe|dinner/, "orange"],
    [/buy|order|amazon|target/, "teal"],
    [/soon|later|someday|eventually/, "purple"],
    [/this week|today|to ?do|tasks?/, "blue"],
    [/gift|birthday|date/, "pink"],
    [/bill|pay|money/, "yellow"],
  ];
  for (const [re, c] of rules) if (re.test(t) && !used.includes(c)) return c;
  return COLOR_ORDER.find((c) => !used.includes(c)) ?? COLOR_ORDER[used.length % COLOR_ORDER.length];
}

export type ParsedSection = { title: string; items: string[] };

// Bullets Apple Notes and other apps produce when copied: * - • ◦ ▪ – ☐ ☑ ✓ ✔ [ ] [x] 1. 1)
const BULLET = /^\s*(?:[*\-•◦▪▫‣–—·]|☐|☑|✅|✓|✔|\[[ xX]?\]|\d{1,2}[.)])\s*(?:\[[ xX]?\]\s*)?/;

/**
 * Turn pasted note text into sections.
 * - If the text uses bullets: unbulleted lines are headings, bulleted lines are items.
 * - If it has no bullets at all (Apple Notes checklists often paste as plain lines):
 *   the first line of each blank-line-separated block is the heading, the rest are items.
 * Empty bullets are skipped; duplicate items inside a section are dropped.
 */
export function parseNote(raw: string): ParsedSection[] {
  const lines = raw.replace(/\r\n?/g, "\n").replace(/ /g, " ").split("\n");
  const hasBullets = lines.some((l) => BULLET.test(l) && l.replace(BULLET, "").trim() !== "");
  const sections: ParsedSection[] = [];
  let current: ParsedSection | null = null;
  const clean = (s: string) => s.replace(/\s+/g, " ").trim().replace(/:$/, "").trim();

  const push = (title: string) => {
    current = { title, items: [] };
    sections.push(current);
  };
  const add = (item: string) => {
    if (!current) push("List");
    const sec = current as unknown as ParsedSection;
    if (item && !sec.items.some((i) => i.toLowerCase() === item.toLowerCase())) sec.items.push(item);
  };

  if (hasBullets) {
    for (const line of lines) {
      if (!line.trim()) continue;
      if (BULLET.test(line)) add(clean(line.replace(BULLET, "")));
      else push(clean(line));
    }
  } else {
    let startOfBlock = true;
    for (const line of lines) {
      if (!line.trim()) {
        startOfBlock = true;
        continue;
      }
      if (startOfBlock) push(clean(line));
      else add(clean(line));
      startOfBlock = false;
    }
  }

  // Merge headings that repeat, drop headings that ended up with nothing under them
  // only when they were immediately followed by another heading of the same name.
  const merged: ParsedSection[] = [];
  for (const s of sections) {
    if (!s.title) continue;
    const prev = merged.find((m) => m.title.toLowerCase() === s.title.toLowerCase());
    if (prev) {
      for (const i of s.items) if (!prev.items.some((x) => x.toLowerCase() === i.toLowerCase())) prev.items.push(i);
    } else merged.push({ title: s.title, items: [...s.items] });
  }
  return merged;
}

/** The starting layout if she'd rather start fresh than import. */
export const STARTER_SECTIONS: { title: string; color: ListColor }[] = [
  { title: "To do this week", color: "blue" },
  { title: "To do soon", color: "purple" },
  { title: "To buy", color: "teal" },
  { title: "Food to use this week", color: "orange" },
  { title: "Food ideas coming up", color: "pink" },
  { title: "Groceries", color: "green" },
];

/**
 * Lists as Apple Notes-friendly text: each section title on its own line, items as "• " bullets,
 * a blank line between sections. Pasting it back in with "Paste from Notes" gives the same lists.
 * With no items, a section gets one empty bullet so it's ready to fill in (the weekly template).
 */
export function exportNote(sections: { id: string; title: string }[], items: { section_id: string; text: string }[]): string {
  return sections
    .map((s) => {
      const mine = items.filter((i) => i.section_id === s.id).map((i) => `• ${i.text}`);
      return [s.title, ...(mine.length ? mine : ["• "])].join("\n");
    })
    .join("\n\n");
}
