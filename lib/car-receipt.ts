// A car shop invoice or receipt, as Claude read it, plus matching its lines to the person's own
// maintenance items. Pure, so it runs in the browser, the server and tests. Only the receipt goes to
// Claude; Claude tags each line with a generic job and the matching to your items happens here.
import type { CarItem, CarLogKind } from "./car";

export const JOBS = [
  "oil_change",
  "tire_rotation",
  "engine_air_filter",
  "cabin_air_filter",
  "wipers",
  "brakes",
  "battery",
  "alignment",
  "tires",
  "transmission",
  "coolant",
  "spark_plugs",
  "inspection",
  "none",
] as const;
export type Job = (typeof JOBS)[number];
export const LINE_KINDS = ["service", "repair", "parts", "fee", "other"] as const;
export type LineKind = (typeof LINE_KINDS)[number] & CarLogKind;

export type ReceiptLine = { description: string; cost: number | null; job: Job; kind: LineKind };
export type Receipt = { date: string; shop: string | null; miles: number | null; total: number | null; lines: ReceiptLine[] };

/** Which of your item names fit a generic job. */
const FITS: Record<Exclude<Job, "none" | "inspection">, (name: string) => boolean> = {
  oil_change: (n) => /\boil\b|\blube\b/i.test(n),
  tire_rotation: (n) => /rotat/i.test(n),
  engine_air_filter: (n) => /(engine|air)\s*filter/i.test(n) && !/cabin/i.test(n),
  cabin_air_filter: (n) => /cabin/i.test(n),
  wipers: (n) => /wiper/i.test(n),
  brakes: (n) => /brake/i.test(n),
  battery: (n) => /batter/i.test(n),
  alignment: (n) => /align/i.test(n),
  tires: (n) => /\btires?\b/i.test(n) && !/rotat|align|pressure/i.test(n),
  transmission: (n) => /transmission|\btrans\b/i.test(n),
  coolant: (n) => /coolant|antifreeze|radiator/i.test(n),
  spark_plugs: (n) => /spark/i.test(n),
};

/** The person's maintenance item for a receipt line, if one fits. */
export function matchItem(job: Job, items: Pick<CarItem, "id" | "name">[]): string | null {
  if (job === "none" || job === "inspection") return null;
  return items.find((i) => FITS[job](i.name))?.id ?? null;
}

const ymd = /^\d{4}-\d{2}-\d{2}$/;
const money = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1_000_000 ? Math.round(v * 100) / 100 : null);

/** Keep only well-formed parts of what Claude read. A missing or future date becomes today. */
export function validateReceipt(raw: unknown, today: string): Receipt {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const date = typeof r.date === "string" && ymd.test(r.date) && !Number.isNaN(Date.parse(r.date)) && r.date <= today ? r.date : today;
  const shop = typeof r.shop === "string" && r.shop.trim() ? r.shop.trim().slice(0, 80) : null;
  const miles = typeof r.miles === "number" && Number.isFinite(r.miles) && r.miles > 0 && r.miles <= 2_000_000 ? Math.round(r.miles) : null;
  const lines: ReceiptLine[] = [];
  for (const l of Array.isArray(r.lines) ? r.lines.slice(0, 60) : []) {
    if (!l || typeof l !== "object") continue;
    const x = l as Record<string, unknown>;
    const description = typeof x.description === "string" ? x.description.trim().replace(/\s+/g, " ").slice(0, 120) : "";
    if (!description) continue;
    const job = (JOBS as readonly string[]).includes(x.job as string) ? (x.job as Job) : "none";
    let kind = (LINE_KINDS as readonly string[]).includes(x.kind as string) ? (x.kind as LineKind) : "other";
    if (job !== "none" && kind !== "repair") kind = "service";
    lines.push({ description, cost: money(x.cost), job, kind });
  }
  return { date, shop, miles, total: money(r.total), lines };
}

export const sumLines = (lines: { cost: number | null }[]) => Math.round(lines.reduce((n, l) => n + (l.cost ?? 0), 0) * 100) / 100;

/** Marks a log entry as from a receipt, so the same receipt isn't logged twice by accident. */
export const receiptNote = (shop: string | null) => `🧾 ${shop ?? "Shop receipt"}`;
