import { NextResponse } from "next/server";
import { cardsFor } from "@/lib/card-vault";
import { supabaseServer } from "@/lib/supabase/server";
import { todayCT } from "@/lib/time";

export const maxDuration = 30;

/** The Cards tile: Card Vault's selling queue in numbers, with its "Ship ..." tasks brought up to date. */
export async function GET() {
  const supabase = await supabaseServer();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  try {
    return NextResponse.json(await cardsFor(supabase, userId, claims.claims.email as string | undefined, todayCT()));
  } catch (err) {
    console.error("card vault sync failed", err);
    return NextResponse.json({ error: "Couldn't reach Card Vault." }, { status: 502 });
  }
}
