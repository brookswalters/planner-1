// People (your person first): types and pure helpers. Private by default: nothing here is sent to Claude.
import { addDays, daysBetween } from "./time";

export type Person = {
  id: string;
  user_id: string;
  name: string;
  nickname: string | null;
  relationship: string | null;
  pinned: boolean;
  notes: string | null;
  created_at: string;
};

export const NOTE_KINDS = ["likes", "dislikes", "favorite", "size", "gift_idea", "date_idea", "important_date", "note"] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];

export type PersonNote = {
  id: string;
  person_id: string;
  kind: NoteKind;
  category: string | null;
  title: string;
  details: string | null;
  link: string | null;
  price: number | null;
  status: string | null;
  occasion: string | null;
  happens_on: string | null;
  created_at: string;
};

export const FAVORITE_CATEGORIES = [
  { key: "food", label: "Food", emoji: "🍝" },
  { key: "restaurant", label: "Restaurants", emoji: "🍽️" },
  { key: "drink", label: "Drinks", emoji: "🍹" },
  { key: "coffee", label: "Coffee order", emoji: "☕" },
  { key: "snack", label: "Snacks", emoji: "🍫" },
  { key: "flower", label: "Flowers", emoji: "💐" },
  { key: "color", label: "Colors", emoji: "🎨" },
  { key: "brand", label: "Brands", emoji: "🛍️" },
  { key: "show", label: "Shows & movies", emoji: "📺" },
  { key: "music", label: "Music", emoji: "🎵" },
  { key: "other", label: "Other", emoji: "✨" },
];
export const SIZE_CATEGORIES = ["Shirt", "Pants", "Dress", "Shoe", "Ring", "Bra", "Hat", "Other"];
export const OCCASIONS = [
  { key: "birthday", label: "Birthday" },
  { key: "anniversary", label: "Anniversary" },
  { key: "christmas", label: "Christmas" },
  { key: "valentines", label: "Valentine's" },
  { key: "just_because", label: "Just because" },
];
export const occasionLabel = (k: string | null) => OCCASIONS.find((o) => o.key === k)?.label ?? null;

export const GIFT_STAGES = ["idea", "bought", "given"] as const;
export const nextGiftStage = (s: string | null) => (s === "idea" || !s ? "bought" : s === "bought" ? "given" : null);

/** The next time a yearly date comes around, on or after today (Feb 29 → Feb 28 in other years, like the database). */
export function nextOccurrence(date: string, today: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const ty = +today.slice(0, 4);
  const at = (year: number) => {
    const dt = new Date(Date.UTC(year, m - 1, d));
    if (dt.getUTCMonth() !== m - 1) dt.setUTCDate(0); // rolled into March: use the last day of Feb
    return dt.toISOString().slice(0, 10);
  };
  if (y > ty) return date; // a one-off in the future
  const thisYear = at(ty);
  return thisYear >= today ? thisYear : at(ty + 1);
}

export function upcomingDates(notes: PersonNote[], today: string) {
  return notes
    .filter((n) => n.kind === "important_date" && n.happens_on)
    .map((n) => {
      const next = nextOccurrence(n.happens_on!, today);
      const turning = n.occasion === "birthday" && +n.happens_on!.slice(0, 4) > 1900 ? +next.slice(0, 4) - +n.happens_on!.slice(0, 4) : null;
      return { note: n, next, days: daysBetween(today, next), turning };
    })
    .sort((a, b) => a.days - b.days);
}

export const countdown = (days: number) => (days === 0 ? "Today" : days === 1 ? "Tomorrow" : `in ${days} days`);

/** Memories that include this person (by name or nickname, any case). */
export function memoriesWith<T extends { people: string[] }>(person: Pick<Person, "name" | "nickname">, memories: T[]): T[] {
  const keys = [person.name, person.nickname, person.name.split(/\s+/)[0]].filter(Boolean).map((s) => s!.trim().toLowerCase());
  return memories.filter((m) => m.people.some((p) => keys.includes(p.trim().toLowerCase())));
}

/** "What to get" helper: total spent on given gifts and how many ideas are waiting. */
export function giftSummary(notes: PersonNote[]) {
  const gifts = notes.filter((n) => n.kind === "gift_idea");
  const given = gifts.filter((g) => g.status === "given");
  return {
    ideas: gifts.filter((g) => !g.status || g.status === "idea").length,
    bought: gifts.filter((g) => g.status === "bought").length,
    given: given.length,
    spent: given.reduce((s, g) => s + (g.price ? Number(g.price) : 0), 0),
  };
}

export const twoWeeksOut = (today: string) => addDays(today, 14);
