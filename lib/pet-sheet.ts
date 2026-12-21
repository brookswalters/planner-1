// Pet-sitter sheet (pure): what goes on the printable page for a sitter, boarder or emergency vet.
// Owner-only data; the page is printed or saved as a PDF on the device and never sent to Claude.
import { addDays } from "./time";
import { everyLabel, type CareItem, type PetMed, type Weight } from "./hank";
import { shotDue, shotEveryText, type PetShot } from "./pet-shots";

export type SheetInfo = {
  microchip: string | null;
  vet_clinic: string | null;
  vet_phone: string | null;
  emergency_contact: string | null;
  feeding: string | null;
  sitter_notes: string | null;
};
export const EMPTY_INFO: SheetInfo = { microchip: null, vet_clinic: null, vet_phone: null, emergency_contact: null, feeding: null, sitter_notes: null };

export type SheetPart = "contacts" | "feeding" | "meds" | "vaccines" | "weight" | "notes";
export const SHEET_PARTS: { id: SheetPart; label: string }[] = [
  { id: "contacts", label: "Vet, emergency contact & microchip" },
  { id: "feeding", label: "Feeding & daily routine" },
  { id: "meds", label: "Meds" },
  { id: "vaccines", label: "Vaccines" },
  { id: "weight", label: "Weight" },
  { id: "notes", label: "Notes & quirks" },
];

export type SheetData = {
  info: SheetInfo;
  items: Pick<CareItem, "label">[];
  meds: PetMed[];
  shots: PetShot[];
  weights: Weight[];
};

/** Meds a sitter gives: name, how often, and the next one due (or when it was last given). */
export function sheetMeds(meds: PetMed[]) {
  return meds
    .filter((m) => m.active)
    .map((m) => ({ name: m.name, how: everyLabel(m.every_days), next: m.last_given ? addDays(m.last_given, m.every_days) : null }));
}

/** Vaccines with last done and next due, soonest due first; ones with no dates at all are left off. */
export function sheetShots(shots: PetShot[]) {
  return shots
    .map((s) => ({ name: s.name, how: shotEveryText(s.every_months), last: s.last_on, next: shotDue(s) }))
    .filter((s) => s.last || s.next)
    .sort((a, b) => (a.next ?? "9999").localeCompare(b.next ?? "9999"));
}

export const latestWeight = (weights: Weight[]) => [...weights].sort((a, b) => b.day.localeCompare(a.day))[0] ?? null;

/** Which parts have something to show, so empty ones don't print as blank boxes. */
export function filledParts(d: SheetData): Set<SheetPart> {
  const out = new Set<SheetPart>();
  const i = d.info;
  if (i.vet_clinic || i.vet_phone || i.emergency_contact || i.microchip) out.add("contacts");
  if (i.feeding || d.items.length) out.add("feeding");
  if (sheetMeds(d.meds).length) out.add("meds");
  if (sheetShots(d.shots).length) out.add("vaccines");
  if (d.weights.length) out.add("weight");
  if (i.sitter_notes) out.add("notes");
  return out;
}

/** Trim and blank out empty fields before saving. */
export function cleanInfo(i: SheetInfo): SheetInfo {
  const t = (s: string | null, n: number) => (s ?? "").trim().slice(0, n) || null;
  return {
    microchip: t(i.microchip, 60),
    vet_clinic: t(i.vet_clinic, 120),
    vet_phone: t(i.vet_phone, 40),
    emergency_contact: t(i.emergency_contact, 200),
    feeding: t(i.feeding, 1000),
    sitter_notes: t(i.sitter_notes, 2000),
  };
}
