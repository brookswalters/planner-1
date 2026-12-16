import { NextResponse } from "next/server";
import { z } from "zod";
import { milesNow, type Car, type CarItem } from "@/lib/car";
import { LINE_KINDS, receiptNote, sumLines } from "@/lib/car-receipt";
import { readCarReceipt } from "@/lib/car-receipt-read";
import { ParseError } from "@/lib/claude";
import { supabaseServer } from "@/lib/supabase/server";
import { ctToISO, todayCT } from "@/lib/time";

export const maxDuration = 60;

async function auth() {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getClaims();
  return { supabase, userId: data?.claims?.sub ?? null };
}

const Read = z.object({
  file: z.string().min(100).max(6_000_000), // base64
  mediaType: z.enum(["image/jpeg", "image/png", "image/webp", "application/pdf"]),
});

/** Read a shop receipt. Only the file goes to Claude; nothing is saved until the person confirms (PUT). */
export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = Read.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "That file didn't come through, or it's too big. Try a photo instead." }, { status: 400 });
  try {
    return NextResponse.json({ receipt: await readCarReceipt({ data: body.data.file, mediaType: body.data.mediaType }, todayCT()) });
  } catch (err) {
    if (err instanceof ParseError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("car receipt read failed", err);
    return NextResponse.json({ error: "Couldn't read that receipt. Try again." }, { status: 500 });
  }
}

const Line = z.object({
  title: z.string().trim().min(1).max(120),
  cost: z.number().min(0).max(1_000_000).nullable(),
  /** One of your maintenance items, "inspection" for the yearly inspection, or null for a plain log entry. */
  target: z.string().max(64).nullable(),
  kind: z.enum(LINE_KINDS),
});
const Save = z.object({
  car_id: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  shop: z.string().trim().max(80).nullable(),
  miles: z.number().int().min(0).max(2_000_000).nullable(),
  lines: z.array(Line).min(1).max(60),
  again: z.boolean().optional(),
});

/**
 * Log a checked receipt on one car: matched maintenance items reset (finishing their Car task if one is
 * open), the yearly inspection moves a year on, everything else becomes a log entry. The odometer
 * reading updates the car.
 */
export async function PUT(req: Request) {
  const { supabase, userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = Save.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const today = todayCT();
  const { car_id, shop, miles, lines } = body.data;
  const date = body.data.date > today ? today : body.data.date;
  const note = receiptNote(shop);

  const { data: carRow } = await supabase.from("cars").select("*").eq("id", car_id).maybeSingle();
  if (!carRow) return NextResponse.json({ error: "That car is gone." }, { status: 404 });
  let car = carRow as Car;
  const { data: itemRows } = await supabase.from("car_items").select("*").eq("car_id", car_id);
  const items = (itemRows ?? []) as CarItem[];

  if (!body.data.again) {
    const { data: dupe } = await supabase.from("car_logs").select("id").eq("car_id", car_id).eq("day", date).eq("notes", note).limit(1);
    if (dupe?.length) return NextResponse.json({ duplicate: true }, { status: 409 });
  }

  // A newer odometer reading updates the car, so "~miles" and mileage reminders are right.
  if (miles != null && (!car.miles_on || date >= car.miles_on)) {
    await supabase.from("cars").update({ miles, miles_on: date }).eq("id", car_id);
    car = { ...car, miles, miles_on: date };
  }
  const milesThen = miles ?? milesNow(car, date);

  const reset: string[] = [];
  let inspection = false;
  const logs: Record<string, unknown>[] = [];
  const plain = (l: z.infer<typeof Line>, kind: string, item_id: string | null = null) =>
    logs.push({ user_id: userId, car_id, item_id, day: date, kind, title: l.title, cost: l.cost, miles: milesThen, notes: note });

  // Lines for the same item are one job (e.g. parts + labor).
  const byItem = new Map<string, z.infer<typeof Line>[]>();
  for (const l of lines) {
    if (l.target && l.target !== "inspection" && items.some((i) => i.id === l.target)) byItem.set(l.target, [...(byItem.get(l.target) ?? []), l]);
    else if (l.target === "inspection") {
      inspection = true;
      plain(l, l.kind === "service" ? "fee" : l.kind);
    } else plain(l, l.kind);
  }

  for (const [itemId, ls] of byItem) {
    const item = items.find((i) => i.id === itemId)!;
    const cost = ls.some((l) => l.cost != null) ? sumLines(ls) : null;
    const title = ls.length === 1 ? ls[0].title : item.name;
    const newer = !item.last_done || date >= item.last_done;
    const { data: open } = newer
      ? await supabase.from("tasks").select("id").eq("car_item_id", itemId).in("status", ["todo", "doing"]).limit(1)
      : { data: [] };
    if (open?.length) {
      // Finishing the task resets the item and writes the log entry (car_task_done trigger); add the details.
      await supabase.from("tasks").update({ status: "done", completed_at: ctToISO(date, 12 * 60) }).eq("id", open[0].id);
      const { data: log } = await supabase.from("car_logs").select("id").eq("item_id", itemId).eq("day", date).order("created_at", { ascending: false }).limit(1);
      if (log?.length) await supabase.from("car_logs").update({ title, cost, miles: milesThen, notes: note, kind: ls[0].kind === "repair" ? "repair" : "service" }).eq("id", log[0].id);
      else logs.push({ user_id: userId, car_id, item_id: itemId, day: date, kind: "service", title, cost, miles: milesThen, notes: note });
    } else {
      if (newer) await supabase.from("car_items").update({ last_done: date, last_miles: milesThen ?? item.last_miles }).eq("id", itemId);
      logs.push({ user_id: userId, car_id, item_id: itemId, day: date, kind: ls[0].kind === "repair" ? "repair" : "service", title, cost, miles: milesThen, notes: note });
    }
    if (newer) reset.push(item.name);
  }

  if (inspection) {
    const { data: open } = await supabase.from("tasks").select("id").eq("car_id", car_id).eq("car_task", "inspection").in("status", ["todo", "doing"]).limit(1);
    if (open?.length) await supabase.from("tasks").update({ status: "done", completed_at: ctToISO(date, 12 * 60) }).eq("id", open[0].id);
    // The next one is due a year from the day it was done (finishing the task above counts from the old due date).
    const next = new Date(Date.parse(`${date}T12:00:00Z`));
    next.setUTCFullYear(next.getUTCFullYear() + 1);
    await supabase.from("cars").update({ inspection_due: next.toISOString().slice(0, 10) }).eq("id", car_id);
  }

  if (logs.length) {
    const { error } = await supabase.from("car_logs").insert(logs);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  await supabase.rpc("car_due_tasks", { p_today: today });
  return NextResponse.json({ logged: lines.length, total: sumLines(lines), reset, inspection });
}
