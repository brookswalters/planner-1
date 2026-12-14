import { createHash, randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";

async function uid() {
  const { data } = await (await supabaseServer()).auth.getClaims();
  return data?.claims?.sub ?? null;
}

/** Make a new Siri/Shortcuts token. It's shown once; only its hash is stored. Replaces any old one. */
export async function POST() {
  const userId = await uid();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const token = "lh_" + randomBytes(24).toString("base64url");
  const admin = supabaseAdmin();
  await admin.from("api_tokens").delete().eq("user_id", userId);
  const { error } = await admin
    .from("api_tokens")
    .insert({ user_id: userId, token_hash: createHash("sha256").update(token).digest("hex"), label: "Siri & Shortcuts" });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ token });
}

/** Turn the Shortcut off: the old token stops working at once. */
export async function DELETE() {
  const userId = await uid();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  await supabaseAdmin().from("api_tokens").delete().eq("user_id", userId);
  return NextResponse.json({ ok: true });
}
