import { NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";

const Sub = z.object({
  endpoint: z.string().url().max(2000),
  keys: z.object({ p256dh: z.string().min(1).max(500), auth: z.string().min(1).max(500) }),
});

async function userId() {
  const { data } = await (await supabaseServer()).auth.getClaims();
  return data?.claims?.sub ?? null;
}

/** Save this device's push subscription for the signed-in person. */
export async function POST(req: Request) {
  const uid = await userId();
  if (!uid) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = Sub.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Bad subscription" }, { status: 400 });
  const admin = supabaseAdmin();
  // A device's endpoint may have belonged to someone else who signed out on it: it moves to this person.
  await admin.from("push_subscriptions").delete().eq("endpoint", body.data.endpoint);
  const { error } = await admin.from("push_subscriptions").insert({
    user_id: uid,
    endpoint: body.data.endpoint,
    p256dh: body.data.keys.p256dh,
    auth: body.data.keys.auth,
    user_agent: req.headers.get("user-agent")?.slice(0, 300) ?? null,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

/** Forget this device (turning notifications off, or signing out). */
export async function DELETE(req: Request) {
  const uid = await userId();
  if (!uid) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = z.object({ endpoint: z.string().max(2000) }).safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  await supabaseAdmin().from("push_subscriptions").delete().eq("endpoint", body.data.endpoint).eq("user_id", uid);
  return NextResponse.json({ ok: true });
}
