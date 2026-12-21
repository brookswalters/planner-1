// The bridge to Card Vault (the separate card app on its own Supabase project). Server-only: it holds Card
// Vault's secret key, so it only ever reads and writes rows of the Card Vault account whose sign-in email
// matches the Life Hub user's. Anyone without a matching Card Vault account (like your person) gets nothing.
import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { buildQueue, shipTask, summarize, type CardsResponse, type CvCard, type CvLot, type CvSale, type QueueItem } from "./cards";
import { addDays } from "./time";

export const cardVaultConfigured = () => !!(process.env.CARD_VAULT_SUPABASE_URL && process.env.CARD_VAULT_SECRET_KEY);

let client: SupabaseClient | null = null;
function cv(): SupabaseClient {
  client ??= createClient(process.env.CARD_VAULT_SUPABASE_URL!, process.env.CARD_VAULT_SECRET_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}

const owners = new Map<string, string | null>(); // Life Hub email -> Card Vault user id, for this server instance

/** The Card Vault account with the same sign-in email, or null. */
export async function cardVaultUserFor(email: string | null | undefined): Promise<string | null> {
  if (!cardVaultConfigured() || !email) return null;
  const key = email.trim().toLowerCase();
  if (owners.has(key)) return owners.get(key)!;
  // Card Vault is a one-person app (sign-ups off), so its user list is tiny.
  const { data, error } = await cv().auth.admin.listUsers({ page: 1, perPage: 50 });
  if (error) throw error;
  const id = data.users.find((u) => u.email?.toLowerCase() === key)?.id ?? null;
  owners.set(key, id);
  return id;
}

/** Everything still in the pipeline, plus what sold or shipped recently (for "sold this month"). */
export async function loadQueue(cvUid: string, today: string): Promise<QueueItem[]> {
  const since = `${addDays(`${today.slice(0, 7)}-01`, -45)}T00:00:00Z`;
  const { data: sales, error } = await cv()
    .from("sales")
    .select("id, card_id, lot_id, photographed_at, priced_at, list_price, listed_at, sold_at, shipped_at, net")
    .eq("user_id", cvUid)
    .or(`shipped_at.is.null,shipped_at.gte.${since},sold_at.gte.${since}`)
    .limit(2000);
  if (error) throw error;
  const rows = (sales ?? []) as CvSale[];
  const cardIds = [...new Set(rows.filter((s) => !s.lot_id).map((s) => s.card_id))];
  const lotIds = [...new Set(rows.map((s) => s.lot_id).filter((x): x is string => !!x))];
  const cards: CvCard[] = [];
  for (let i = 0; i < cardIds.length; i += 200) {
    const { data, error: e } = await cv()
      .from("cards")
      .select("id, player, year, brand, set_name, card_number, parallel, serial_number, graded, grader, grade")
      .eq("user_id", cvUid)
      .in("id", cardIds.slice(i, i + 200));
    if (e) throw e;
    cards.push(...((data ?? []) as CvCard[]));
  }
  const { data: lots, error: le } = lotIds.length
    ? await cv().from("sale_lots").select("id, name").eq("user_id", cvUid).in("id", lotIds)
    : { data: [], error: null };
  if (le) throw le;
  return buildQueue(rows, cards, (lots ?? []) as CvLot[]);
}

/** Tick (or untick) Shipped on a sale, or on every card of a lot. Only sold rows of this account change. */
export async function setShipped(cvUid: string, ref: string, shipped: boolean) {
  const [kind, id] = ref.split(":");
  const base = cv()
    .from("sales")
    .update({ shipped_at: shipped ? new Date().toISOString() : null })
    .eq("user_id", cvUid)
    .not("sold_at", "is", null);
  const scoped = kind === "lot" ? base.eq("lot_id", id) : base.eq("id", id).is("lot_id", null);
  // Unticking only undoes a ship from the planner, not an in-person sale (shipped = sold).
  const { error } = shipped ? await scoped.is("shipped_at", null) : await scoped.not("shipped_at", "is", null);
  if (error) throw error;
}

type Task = { id: string; card_ref: string; status: string; completed_at: string | null };

/**
 * Keep the planner's "Ship ..." tasks in step with Card Vault:
 * - a sold item with no task gets one (unless its task was just finished here: then Shipped is re-sent);
 * - an open task whose item shipped in Card Vault is finished; one whose sale was undone is removed.
 * `lh` is the user's own client (RLS) or the cron's admin client; `uid` is the Life Hub user.
 */
export async function syncShipTasks(lh: SupabaseClient, uid: string, cvUid: string, items: QueueItem[], today: string) {
  const toShip = new Map(items.filter((i) => i.step === "ship").map((i) => [i.ref, i]));
  const known = new Map(items.map((i) => [i.ref, i]));
  const { data, error } = await lh
    .from("tasks")
    .select("id, card_ref, status, completed_at")
    .eq("user_id", uid)
    .not("card_ref", "is", null)
    .or(`status.in.(todo,doing,dropped),completed_at.gte.${addDays(today, -3)}T00:00:00Z`);
  if (error) throw error;
  const tasks = (data ?? []) as Task[];
  const open = tasks.filter((t) => t.status === "todo" || t.status === "doing");
  const recentlyDone = new Set(tasks.filter((t) => t.status === "done").map((t) => t.card_ref));
  // Ship reminders the person deleted: don't make them again.
  const dismissed = new Set(tasks.filter((t) => t.status === "dropped").map((t) => t.card_ref));
  let added = 0;
  let closed = 0;

  for (const [ref, item] of toShip) {
    if (open.some((t) => t.card_ref === ref) || dismissed.has(ref)) continue;
    if (recentlyDone.has(ref)) {
      await setShipped(cvUid, ref, true); // checked off here, but Card Vault didn't hear about it
      continue;
    }
    const { error: e } = await lh.from("tasks").insert({ user_id: uid, plan_date: today, ...shipTask(item, today) });
    if (e && e.code !== "23505") throw e; // 23505: another device just made it
    if (!e) added++;
  }
  for (const t of open) {
    if (toShip.has(t.card_ref)) continue;
    const item = known.get(t.card_ref);
    if (item?.step === "done") {
      await lh.from("tasks").update({ status: "done", completed_at: new Date().toISOString() }).eq("id", t.id);
    } else {
      await lh.from("tasks").delete().eq("id", t.id); // the sale was undone or removed in Card Vault
    }
    closed++;
  }
  return { added, closed };
}

/** Load, sync tasks, summarize: what the Cards tile asks for. */
export async function cardsFor(lh: SupabaseClient, uid: string, email: string | null | undefined, today: string): Promise<CardsResponse> {
  const cvUid = await cardVaultUserFor(email);
  if (!cvUid) return { linked: false };
  const items = await loadQueue(cvUid, today);
  await syncShipTasks(lh, uid, cvUid, items, today);
  return { linked: true, appUrl: process.env.NEXT_PUBLIC_CARD_VAULT_URL || null, ...summarize(items, today) };
}
