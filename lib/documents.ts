// Warranties & documents (pure): kinds, and when one needs attention.
import { daysBetween } from "@/lib/time";

export type DocKind = "warranty" | "receipt" | "manual" | "id" | "insurance" | "other";
export type Doc = {
  id: string;
  kind: DocKind;
  title: string;
  bought_on: string | null;
  expires_on: string | null;
  amount: number | null;
  notes: string | null;
  file_path: string | null;
  file_type: string | null;
  /** Renews every this many months (a license every 96, insurance every 12). */
  renew_months?: number | null;
  /** Remind this many days ahead; null uses the default for the kind. */
  remind_days?: number | null;
  renewed_on?: string | null;
};

export const DOC_KINDS: { id: DocKind; label: string; one: string; emoji: string; expiresLabel: string; dateLabel: string }[] = [
  { id: "warranty", label: "Warranties", one: "Warranty", emoji: "🛡️", expiresLabel: "Warranty ends", dateLabel: "Warranty ends" },
  { id: "id", label: "IDs & passports", one: "ID or passport", emoji: "🪪", expiresLabel: "Expires", dateLabel: "Expires" },
  { id: "insurance", label: "Insurance", one: "Insurance", emoji: "📑", expiresLabel: "Renews", dateLabel: "Renews" },
  { id: "receipt", label: "Receipts", one: "Receipt", emoji: "🧾", expiresLabel: "Return window closes", dateLabel: "Return by" },
  { id: "manual", label: "Manuals", one: "Manual", emoji: "📘", expiresLabel: "Expires", dateLabel: "Expires (optional)" },
  { id: "other", label: "Other", one: "Other", emoji: "📄", expiresLabel: "Expires", dateLabel: "Expires" },
];
export const kindOf = (k: DocKind) => DOC_KINDS.find((x) => x.id === k) ?? DOC_KINDS[DOC_KINDS.length - 1];

/** How far ahead to warn: IDs and passports take a while to renew. */
export const leadDays = (k: DocKind) => (k === "id" ? 120 : 30);
export const isPassport = (d: Pick<Doc, "kind" | "title">) => d.kind === "id" && /passport/i.test(d.title ?? "");
/** Your own lead time if you set one; else passports 6 months, other IDs 4, everything else 1. */
export const leadFor = (d: Pick<Doc, "kind"> & Partial<Pick<Doc, "title" | "remind_days">>) =>
  d.remind_days ?? (d.title && isPassport({ kind: d.kind, title: d.title }) ? 180 : leadDays(d.kind));

export function docState(d: Pick<Doc, "kind" | "expires_on"> & Partial<Pick<Doc, "title" | "remind_days">>, today: string): { state: "expired" | "soon" | "ok" | "none"; label: string } {
  if (!d.expires_on) return { state: "none", label: "" };
  const n = daysBetween(today, d.expires_on);
  const what = kindOf(d.kind).expiresLabel.toLowerCase();
  if (n < 0) return { state: "expired", label: d.kind === "warranty" ? "Warranty ended" : d.kind === "receipt" ? "Return window closed" : "Expired" };
  if (n <= leadFor(d)) return { state: "soon", label: n === 0 ? `${kindOf(d.kind).expiresLabel} today` : `${kindOf(d.kind).expiresLabel} in ${n} day${n === 1 ? "" : "s"}` };
  return { state: "ok", label: `${what[0].toUpperCase()}${what.slice(1)} ${d.expires_on}` };
}

/** "Mar 1, 2027" */
export const longish = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });
export function docLine(d: Pick<Doc, "kind" | "expires_on"> & Partial<Pick<Doc, "title" | "remind_days">>, today: string) {
  const s = docState(d, today);
  return s.state === "ok" ? `${kindOf(d.kind).expiresLabel} ${longish(d.expires_on!)}` : s.label;
}
