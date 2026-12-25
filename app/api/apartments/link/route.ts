import { NextResponse } from "next/server";
import { z } from "zod";
import { EMPTY_FIELDS, foundLabels, readListingHtml } from "@/lib/listing-read";
import { FetchRefused, fetchPublicPage } from "@/lib/safe-fetch";
import { supabaseServer } from "@/lib/supabase/server";

export const maxDuration = 30;

const Body = z.object({ url: z.string().trim().min(8).max(2000) });

/** Fill the Add a place form from a listing link: opens the page and reads its built-in data. No Claude. Not saved. */
export async function POST(req: Request) {
  const supabase = await supabaseServer();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Paste the listing's link." }, { status: 400 });
  const url = body.data.url;
  try {
    const page = await fetchPublicPage(url);
    // Big listing sites often refuse apps (403, 429 or a bot check): keep the link and say so.
    const blocked = page.status === 403 || page.status === 429 || page.status === 503 || /captcha|are you a human|access denied|press (?:&amp; )?hold/i.test(page.html.slice(0, 20_000));
    if (page.status === 404 || page.status === 410) return NextResponse.json({ fields: { ...EMPTY_FIELDS, url }, found: [], note: "That listing is gone (the site says it doesn't exist)." });
    if (blocked || page.status >= 400) {
      return NextResponse.json({
        fields: { ...EMPTY_FIELDS, url },
        found: [],
        note: "That site wouldn't let the app read the page. The link is saved: copy the page text and paste it below to fill in the rest.",
      });
    }
    const fields = readListingHtml(page.html, url);
    const found = foundLabels(fields);
    return NextResponse.json({
      fields,
      found,
      note: found.length ? null : "The page didn't have listing details the app could read. Copy the page text and paste it below.",
    });
  } catch (err) {
    if (err instanceof FetchRefused) return NextResponse.json({ error: err.message }, { status: 400 });
    console.error("listing link failed", err);
    return NextResponse.json({ error: "Couldn't open that link." }, { status: 500 });
  }
}
