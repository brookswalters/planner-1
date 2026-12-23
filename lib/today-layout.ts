// Customize Today (pure): which tiles show and in what order. The tasks area (Top 3, brain dump, timeline,
// task list) always stays; everything below it can be hidden or moved. Saved on your profile.

export type TileId =
  | "due" | "habits" | "checkin" | "plan" | "dinner" | "money-nudge" | "money-wrap" | "claude-limit" | "reset"
  | "renewals" | "checkups" | "pet-shots" | "tomorrow" | "radar" | "weather" | "people" | "us" | "trip" | "move" | "pets"
  | "gym" | "play" | "cards" | "backup" | "on-this-day" | "goals" | "week" | "slipping";

/** "reflect" tiles sit under the timeline on wide screens, as before; the rest go in the right column. */
export type TileInfo = { id: TileId; label: string; emoji: string; when: string; reflect?: boolean };

/** Default order: the order Today always had. */
export const TILES: TileInfo[] = [
  { id: "due", label: "Due soon", emoji: "⏰", when: "Tasks with a due date in the next few days" },
  { id: "habits", label: "Habits & routines", emoji: "✅", when: "Today's habits and routine checklists" },
  { id: "checkin", label: "Mood check-in", emoji: "🙂", when: "Mood and energy, once a day" },
  { id: "plan", label: "Plan next week", emoji: "🧭", when: "Near the end of the week" },
  { id: "dinner", label: "Last night's dinner", emoji: "🍽️", when: "The morning after a planned dinner" },
  { id: "money-nudge", label: "Money to update", emoji: "💵", when: "When imports or balances get old" },
  { id: "money-wrap", label: "Money wrap-up", emoji: "📊", when: "At the start of a month" },
  { id: "claude-limit", label: "Claude spend limit", emoji: "🤖", when: "Near your monthly limit" },
  { id: "reset", label: "New-year reset", emoji: "🧹", when: "Dec 26 to Jan 14" },
  { id: "renewals", label: "Time to renew", emoji: "🗂️", when: "IDs, insurance and documents coming due" },
  { id: "checkups", label: "Check-ups to book", emoji: "🩺", when: "A month before a check-up is due" },
  { id: "pet-shots", label: "Pet vaccines", emoji: "💉", when: "A month before a shot is due" },
  { id: "tomorrow", label: "Tomorrow", emoji: "🗓️", when: "In the evening, when tomorrow is busy" },
  { id: "radar", label: "Bills & renewals this week", emoji: "📡", when: "Bills and car dates in the next 7 days" },
  { id: "weather", label: "Weather", emoji: "⛅", when: "Every day" },
  { id: "people", label: "Your person", emoji: "💞", when: "Their next important date and a date idea" },
  { id: "us", label: "Us", emoji: "🫶", when: "Plans and who's handling what" },
  { id: "trip", label: "Next trip", emoji: "🧳", when: "Before and during a trip" },
  { id: "move", label: "Moving", emoji: "🚚", when: "The last 90 days before a move" },
  { id: "pets", label: "Pets today", emoji: "🐾", when: "Each pet's checklist and meds" },
  { id: "gym", label: "Gym this week", emoji: "🏋️", when: "Your weekly gym goal" },
  { id: "play", label: "Play", emoji: "🎮", when: "Daily games and streaks" },
  { id: "cards", label: "Sports cards", emoji: "🃏", when: "Cards to list or ship" },
  { id: "backup", label: "Back up your data", emoji: "💾", when: "Once a month" },
  { id: "on-this-day", label: "On this day", emoji: "📸", when: "Memories and journal from past years", reflect: true },
  { id: "goals", label: "Goals", emoji: "🎯", when: "Your goals' progress", reflect: true },
  { id: "week", label: "This week", emoji: "📈", when: "Tasks done each day this week", reflect: true },
  { id: "slipping", label: "Keeps slipping", emoji: "🐌", when: "Tasks you keep putting off", reflect: true },
];
const IDS = new Set<string>(TILES.map((t) => t.id));
export const tileInfo = (id: TileId) => TILES.find((t) => t.id === id)!;

export type Layout = { order: TileId[]; hidden: TileId[] };
export const DEFAULT_LAYOUT: Layout = { order: TILES.map((t) => t.id), hidden: [] };

/**
 * A saved layout made safe: unknown ids dropped, repeats removed, and any tile added to the app since it was
 * saved put back at its default spot (after the tile it follows by default), shown.
 */
export function normalize(raw: unknown): Layout {
  const r = (raw && typeof raw === "object" ? raw : {}) as { order?: unknown; hidden?: unknown };
  const order: TileId[] = [];
  for (const id of Array.isArray(r.order) ? r.order : []) if (typeof id === "string" && IDS.has(id) && !order.includes(id as TileId)) order.push(id as TileId);
  const hidden = (Array.isArray(r.hidden) ? r.hidden : []).filter((id): id is TileId => typeof id === "string" && IDS.has(id));
  if (!order.length) return { order: DEFAULT_LAYOUT.order.slice(), hidden: [...new Set(hidden)] };
  TILES.forEach((t, i) => {
    if (order.includes(t.id)) return;
    // After the nearest earlier default tile that's in the list; first if none.
    let at = 0;
    for (let j = i - 1; j >= 0; j--) {
      const k = order.indexOf(TILES[j].id);
      if (k >= 0) {
        at = k + 1;
        break;
      }
    }
    order.splice(at, 0, t.id);
  });
  return { order, hidden: [...new Set(hidden)] };
}

/** Move a tile up (-1) or down (+1). */
export function move(l: Layout, id: TileId, by: -1 | 1): Layout {
  const order = l.order.slice();
  const i = order.indexOf(id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= order.length) return l;
  [order[i], order[j]] = [order[j], order[i]];
  return { ...l, order };
}

export const toggle = (l: Layout, id: TileId): Layout => ({ ...l, hidden: l.hidden.includes(id) ? l.hidden.filter((x) => x !== id) : [...l.hidden, id] });

export const isDefault = (l: Layout) => !l.hidden.length && l.order.join() === DEFAULT_LAYOUT.order.join();

/** The tiles to show, in order, split into the two places they go. */
export function placed(l: Layout) {
  const shown = l.order.filter((id) => !l.hidden.includes(id));
  return { main: shown.filter((id) => !tileInfo(id).reflect), reflect: shown.filter((id) => tileInfo(id).reflect), all: shown };
}
