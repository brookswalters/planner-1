import { createHash, randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";

async function uid() {
  const { data } = await (await supabaseServer()).auth.getClaims();
  return data?.claims?.sub ?? null;
}

const FITNESS = "Apple Fitness";
const isFitness = (req: Request) => new URL(req.url).searchParams.get("for") === "fitness";
/** Deletes this person's tokens of one kind; Siri quick-add and Apple Fitness each have their own. */
async function dropKind(userId: string, fitness: boolean) {
  const q = supabaseAdmin().from("api_tokens").delete().eq("user_id", userId);
  await (fitness ? q.eq("label", FITNESS) : q.or(`label.is.null,label.neq."${FITNESS}"`));
}

/** Make a new token (Siri quick-add, or ?for=fitness for Apple Fitness → Gym). It's shown once; only its hash is stored. Replaces the old one of that kind. */
export async function POST(req: Request) {
  const userId = await uid();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const fitness = isFitness(req);
  const token = "lh_" + randomBytes(24).toString("base64url");
  const admin = supabaseAdmin();
  await dropKind(userId, fitness);
  const row: Record<string, string> = { user_id: userId, token_hash: createHash("sha256").update(token).digest("hex"), label: fitness ? FITNESS : "Siri & Shortcuts" };
  const { error } = await admin.from("api_tokens").insert(fitness ? { ...row, scope: "fitness" } : row);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ token });
}

/** Turn it off: the old token stops working at once. */
export async function DELETE(req: Request) {
  const userId = await uid();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  await dropKind(userId, isFitness(req));
  return NextResponse.json({ ok: true });
}
