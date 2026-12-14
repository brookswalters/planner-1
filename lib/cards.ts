// Sports cards: Card Vault's selling queue, as Life Hub shows it. Pure functions, for the server bridge and tests.
// Card Vault's pipeline for each sales row is Photo -> Priced -> Listed -> Sold -> Shipped; cards in a lot share one
// listing and move together, so a lot counts once.
import { ctDateOf } from "./time";

export type CvCard = {
  id: string;
  player: string;
  year: number | null;
  brand: string | null;
  set_name: string | null;
  card_number: string | null;
  parallel: string | null;
  serial_number: string | null;
  graded: boolean | null;
  grader: string | null;
  grade: string | null;
};

export type CvSale = {
  id: string;
  card_id: string;
  lot_id: string | null;
  photographed_at: string | null;
  priced_at: string | null;
  list_price: number | string | null;
  listed_at: string | null;
  sold_at: string | null;
  shipped_at: string | null;
  net: number | string | null;
};

export type CvLot = { id: string; name: string };

export type Step = "photo" | "price" | "list" | "listed" | "ship" | "done";

/** Same rule as Card Vault's nextStep. */
export function nextStep(s: Pick<CvSale, "photographed_at" | "priced_at" | "listed_at" | "sold_at" | "shipped_at">): Step {
  if (s.sold_at) return s.shipped_at ? "done" : "ship";
  if (s.listed_at) return "listed";
  if (!s.photographed_at) return "photo";
  if (!s.priced_at) return "price";
  return "list";
}

/** Short, readable: "2023 Prizm Victor Wembanyama #136 Silver PSA 10". */
export function cardTitle(c: CvCard | undefined): string {
  if (!c) return "card";
  const set = c.set_name?.trim() ?? "";
  const brand = c.brand?.trim() ?? "";
  const parts = [
    c.year ? String(c.year) : "",
    brand && !set.toLowerCase().includes(brand.toLowerCase()) ? brand : "",
    set,
    c.player?.trim() ?? "",
    c.card_number ? `#${c.card_number.trim().replace(/^#/, "")}` : "",
    c.parallel && !/^base$/i.test(c.parallel.trim()) ? c.parallel.trim() : "",
    c.serial_number?.includes("/") ? `/${c.serial_number.split("/")[1].trim()}` : "",
    c.graded && c.grader ? `${c.grader} ${c.grade ?? ""}`.trim() : "",
  ];
  return parts.filter(Boolean).join(" ").replace(/\s+/g, " ").trim() || "card";
}

export type QueueItem = {
  ref: string; // "sale:<id>" | "lot:<id>"
  title: string;
  step: Step;
  count: number; // cards in it
  list_price: number | null;
  sold_on: string | null; // Chicago date
  shipped_on: string | null;
  net: number | null;
  path: string; // Card Vault page for it
};

const n = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));
const r2 = (x: number) => Math.round(x * 100) / 100;

/** One item per sale, or per lot. A lot takes its members' step (they move together) and their summed prices. */
export function buildQueue(sales: CvSale[], cards: CvCard[], lots: CvLot[]): QueueItem[] {
  const cardById = new Map(cards.map((c) => [c.id, c]));
  const lotName = new Map(lots.map((l) => [l.id, l.name]));
  const items: QueueItem[] = [];
  const byLot = new Map<string, CvSale[]>();
  for (const s of sales) {
    if (s.lot_id) {
      byLot.set(s.lot_id, [...(byLot.get(s.lot_id) ?? []), s]);
      continue;
    }
    items.push({
      ref: `sale:${s.id}`,
      title: cardTitle(cardById.get(s.card_id)),
      step: nextStep(s),
      count: 1,
      list_price: n(s.list_price),
      sold_on: s.sold_at ? ctDateOf(s.sold_at) : null,
      shipped_on: s.shipped_at ? ctDateOf(s.shipped_at) : null,
      net: n(s.net),
      path: `/selling/${s.id}`,
    });
  }
  for (const [lotId, members] of byLot) {
    const first = members[0];
    const sum = (k: "list_price" | "net") => {
      const vals = members.map((m) => n(m[k])).filter((v): v is number => v !== null);
      return vals.length ? r2(vals.reduce((a, b) => a + b, 0)) : null;
    };
    items.push({
      ref: `lot:${lotId}`,
      title: lotName.get(lotId)?.trim() || `Lot of ${members.length}`,
      step: nextStep(first),
      count: members.length,
      list_price: sum("list_price"),
      sold_on: first.sold_at ? ctDateOf(first.sold_at) : null,
      shipped_on: first.shipped_at ? ctDateOf(first.shipped_at) : null,
      net: sum("net"),
      path: `/selling/lot/${lotId}`,
    });
  }
  return items;
}

export type CardsSummary = {
  toList: number; // still to photograph, price or list
  listed: number;
  asking: number;
  toShip: QueueItem[]; // oldest sale first
  soldMonth: number;
  netMonth: number;
};

export function summarize(items: QueueItem[], today: string): CardsSummary {
  const ym = today.slice(0, 7);
  const listed = items.filter((i) => i.step === "listed");
  const sold = items.filter((i) => (i.step === "ship" || i.step === "done") && (i.sold_on ?? "").startsWith(ym));
  return {
    toList: items.filter((i) => i.step === "photo" || i.step === "price" || i.step === "list").length,
    listed: listed.length,
    asking: r2(listed.reduce((s, i) => s + (i.list_price ?? 0), 0)),
    toShip: items.filter((i) => i.step === "ship").sort((a, b) => (a.sold_on ?? "").localeCompare(b.sold_on ?? "")),
    soldMonth: sold.length,
    netMonth: r2(sold.reduce((s, i) => s + (i.net ?? 0), 0)),
  };
}

/** What /api/cards returns to the Cards tile. */
export type CardsResponse = { linked: false } | ({ linked: true; appUrl: string | null } & CardsSummary);

/** The planner task for a sold item: urgent once it's been waiting a day (eBay's handling time). */
export function shipTask(item: QueueItem, today: string) {
  const waiting = item.sold_on ? item.sold_on < today : false;
  return {
    title: `Ship ${item.title}${item.count > 1 ? ` (${item.count} cards)` : ""}`,
    area: "cards" as const,
    priority: waiting ? 1 : 2,
    duration_min: 15,
    source: "card-vault",
    card_ref: item.ref,
  };
}

export const isCardRef = (ref: unknown): ref is string => typeof ref === "string" && /^(sale|lot):[0-9a-f-]{36}$/i.test(ref);
