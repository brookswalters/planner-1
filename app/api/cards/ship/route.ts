import { NextResponse } from "next/server";
import { z } from "zod";
import { cardVaultUserFor, setShipped } from "@/lib/card-vault";
import { isCardRef } from "@/lib/cards";
import { supabaseServer } from "@/lib/supabase/server";

const Body = z.object({ ref: z.string().refine(isCardRef), shipped: z.boolean() });

/** A "Ship ..." task was checked off (or back on): tick Shipped in Card Vault to match. */
export async function POST(req: Request) {
  const supabase = await supabaseServer();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  // Only for a task this person actually has: the ref can't be used to touch anything else.
  const { data: task } = await supabase.from("tasks").select("id").eq("card_ref", body.data.ref).limit(1).maybeSingle();
  if (!task) return NextResponse.json({ error: "No such task" }, { status: 404 });
  try {
    const cvUid = await cardVaultUserFor(claims.claims.email as string | undefined);
    if (!cvUid) return NextResponse.json({ error: "No Card Vault account" }, { status: 404 });
    await setShipped(cvUid, body.data.ref, body.data.shipped);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("card vault ship failed", err);
    return NextResponse.json({ error: "Couldn't reach Card Vault." }, { status: 502 });
  }
}
