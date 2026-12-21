// Pet vaccines & checkups (pure): what's due, coming up or needs a first date, per pet. Owner-only; never sent to Claude.
import { addMonths } from "./health";
import type { Pet, Species } from "./hank";
import { daysBetween } from "./time";

export type PetShot = { id: string; pet_id: string; name: string; every_months: number; last_on: string | null; due_on: string | null; notes: string | null };

/** Common ones per kind of pet, each a year apart to start; the vet's certificate says which are every 3 years. */
export const SHOT_IDEAS: Record<Species, string[]> = {
  dog: ["Rabies", "DHPP (distemper/parvo)", "Bordetella", "Leptospirosis", "Yearly exam", "Pet license"],
  cat: ["Rabies", "FVRCP", "FeLV", "Yearly exam"],
  other: ["Yearly exam"],
};
export const SHOT_EVERY: { months: number; label: string }[] = [
  { months: 6, label: "Every 6 months" },
  { months: 12, label: "Every year" },
  { months: 24, label: "Every 2 years" },
  { months: 36, label: "Every 3 years" },
];
export const shotEveryText = (m: number) => SHOT_EVERY.find((e) => e.months === m)?.label ?? `Every ${m} months`;

/** How far ahead "coming up" starts: time to book the vet. */
export const SHOT_HEADS_UP = 30;

export type ShotState = "due" | "soon" | "never" | "ok";
export type ShotItem = { shot: PetShot; pet?: Pet; state: ShotState; due: string | null; days: number | null };

/** The next due date: the certificate's date when you entered one, else the last time plus the interval. */
export function shotDue(s: Pick<PetShot, "every_months" | "last_on" | "due_on">): string | null {
  if (s.due_on) return s.due_on;
  return s.last_on ? addMonths(s.last_on, s.every_months) : null;
}

const RANK: Record<ShotState, number> = { due: 0, soon: 1, never: 2, ok: 3 };

export function shotItems(shots: PetShot[], pets: Pet[], today: string): ShotItem[] {
  return shots
    .map((shot) => {
      const due = shotDue(shot);
      const days = due ? daysBetween(today, due) : null;
      const state: ShotState = days == null ? "never" : days <= 0 ? "due" : days <= SHOT_HEADS_UP ? "soon" : "ok";
      return { shot, pet: pets.find((p) => p.id === shot.pet_id), state, due, days };
    })
    .sort((a, b) => RANK[a.state] - RANK[b.state] || (a.due ?? "").localeCompare(b.due ?? "") || a.shot.name.localeCompare(b.shot.name));
}

/** Ideas not added yet for this pet. */
export function shotIdeas(species: Species | undefined, shots: Pick<PetShot, "name">[]) {
  const have = new Set(shots.map((s) => s.name.toLowerCase()));
  return SHOT_IDEAS[species ?? "dog"].filter((n) => !have.has(n.toLowerCase()));
}

export function shotLine(i: ShotItem, pretty: (d: string) => string) {
  switch (i.state) {
    case "due":
      return i.days === 0 ? "Due today" : `Due since ${pretty(i.due!)}`;
    case "soon":
      return `Due in ${i.days} day${i.days === 1 ? "" : "s"}`;
    case "never":
      return "When was it last done?";
    default:
      return `Next due ${pretty(i.due!)}`;
  }
}
