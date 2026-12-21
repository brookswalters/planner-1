// Home inventory (pure): what you own, room by room, with values for insurance. Owner-only; never sent to Claude.

export type ItemCategory = "electronics" | "furniture" | "appliances" | "jewelry" | "clothing" | "tools" | "sports" | "art" | "kitchen" | "other";
export const CATEGORIES: { id: ItemCategory; label: string; emoji: string }[] = [
  { id: "electronics", label: "Electronics", emoji: "💻" },
  { id: "furniture", label: "Furniture", emoji: "🛋️" },
  { id: "appliances", label: "Appliances", emoji: "🧺" },
  { id: "kitchen", label: "Kitchen", emoji: "🍳" },
  { id: "jewelry", label: "Jewelry & watches", emoji: "💍" },
  { id: "clothing", label: "Clothing & bags", emoji: "👜" },
  { id: "tools", label: "Tools", emoji: "🧰" },
  { id: "sports", label: "Sports & outdoors", emoji: "🚲" },
  { id: "art", label: "Art & collectibles", emoji: "🖼️" },
  { id: "other", label: "Other", emoji: "📦" },
];
export const categoryOf = (c: string) => CATEGORIES.find((x) => x.id === c) ?? CATEGORIES[CATEGORIES.length - 1];

/** Rooms to start from; you can type any other. */
export const ROOMS = ["Living room", "Kitchen", "Bedroom", "Office", "Bathroom", "Garage", "Closet", "Basement", "Outside", "Other"];

export type HomeItem = {
  id: string;
  name: string;
  room: string;
  category: ItemCategory;
  value: number | null;
  quantity: number;
  bought_on: string | null;
  brand: string | null;
  serial: string | null;
  notes: string | null;
  photo_path: string | null;
  document_id: string | null;
};

/** What one line is worth: value × how many. */
export const lineValue = (i: Pick<HomeItem, "value" | "quantity">) => (i.value ?? 0) * (i.quantity || 1);

export type RoomGroup = { room: string; items: HomeItem[]; total: number };

/** Items grouped by room (rooms by total, biggest first), each room's items by value. */
export function byRoom(items: HomeItem[]): RoomGroup[] {
  const map = new Map<string, HomeItem[]>();
  for (const i of items) {
    const k = i.room.trim() || "Other";
    map.set(k, [...(map.get(k) ?? []), i]);
  }
  return [...map.entries()]
    .map(([room, list]) => ({ room, items: list.sort((a, b) => lineValue(b) - lineValue(a) || a.name.localeCompare(b.name)), total: list.reduce((s, i) => s + lineValue(i), 0) }))
    .sort((a, b) => b.total - a.total || a.room.localeCompare(b.room));
}

export function totals(items: HomeItem[]) {
  return {
    count: items.reduce((s, i) => s + (i.quantity || 1), 0),
    value: items.reduce((s, i) => s + lineValue(i), 0),
    noValue: items.filter((i) => i.value == null).length,
    noPhoto: items.filter((i) => !i.photo_path).length,
    /** Pricier things (over $500) with no serial number: worth writing down for a theft claim. */
    noSerial: items.filter((i) => !i.serial && (i.value ?? 0) >= 500 && ["electronics", "appliances", "jewelry", "tools", "sports"].includes(i.category)).length,
  };
}

/** Rooms you've used, then the starter list, without repeats (case-insensitive). */
export function roomChoices(items: Pick<HomeItem, "room">[]) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of [...items.map((i) => i.room.trim()), ...ROOMS])
    if (r && !seen.has(r.toLowerCase())) {
      seen.add(r.toLowerCase());
      out.push(r);
    }
  return out;
}

/** CSV cell: text a spreadsheet would run as a formula gets a leading quote; commas and quotes are escaped. */
const cell = (v: string | number | null) => {
  const s0 = v == null ? "" : String(v);
  const s = typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? `'${s0}` : s0;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** One row per item, for an insurance claim or a spreadsheet. */
export function inventoryCsv(items: HomeItem[]) {
  const rows = [["Room", "Item", "Category", "Brand", "Serial number", "Quantity", "Value each", "Total value", "Bought", "Has photo", "Notes"]];
  for (const g of byRoom(items))
    for (const i of g.items)
      rows.push([
        g.room,
        i.name,
        categoryOf(i.category).label,
        i.brand ?? "",
        i.serial ?? "",
        String(i.quantity || 1),
        i.value == null ? "" : i.value.toFixed(2),
        i.value == null ? "" : lineValue(i).toFixed(2),
        i.bought_on ?? "",
        i.photo_path ? "yes" : "no",
        i.notes ?? "",
      ]);
  return rows.map((r) => r.map(cell).join(",")).join("\n") + "\n";
}

/** "$1,250" style; whole dollars. */
export const dollars = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/** "$1,245.50" → 1245.5; blank → null; nonsense → undefined. */
export function parseValue(s: string): number | null | undefined {
  const t = s.replace(/[$,\s]/g, "");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 && n < 10000000 ? Math.round(n * 100) / 100 : undefined;
}
