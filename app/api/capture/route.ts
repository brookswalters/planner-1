import { createHash } from "crypto";
import { routeCapture } from "@/lib/capture";
import { supabaseAdmin } from "@/lib/supabase/server";

// Quick-add from Siri / Apple Shortcuts / the Share sheet.
// POST with "Authorization: Bearer <token>" and the text as JSON {"text": "..."} or as a plain body.
// Replies in plain text, so the Shortcut can just speak or show it.
// - Lists people: added straight to the right list ("add eggs to groceries").
// - Planner people: saved for review; it shows up on Today to run through Organize (Claude is only
//   called when they tap it there).

const reply = (msg: string, status = 200) => new Response(msg, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

export async function POST(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.replace(/^Bearer\s+/i, "").trim();
  if (!token) return reply("Missing token. Set it up in Life Hub → Settings → Siri & Shortcuts.", 401);
  const admin = supabaseAdmin();
  const { data: tok } = await admin
    .from("api_tokens")
    .select("*")
    .eq("token_hash", createHash("sha256").update(token).digest("hex"))
    .maybeSingle();
  if (!tok || tok.scope === "fitness") return reply("That token doesn't work anymore. Make a new one in Life Hub → Settings.", 401);

  // Text: JSON {text} (or {input}), form field, or a raw body.
  const raw = await req.text();
  let text = raw;
  try {
    const j = JSON.parse(raw);
    if (j && typeof j === "object") text = String(j.text ?? j.input ?? j.Text ?? "");
  } catch {
    if ((req.headers.get("content-type") ?? "").includes("form")) text = new URLSearchParams(raw).get("text") ?? raw;
  }
  text = text.replace(/\s+/g, " ").trim().slice(0, 2000);
  if (!text) return reply("I didn't catch anything to add.", 400);

  const userId = tok.user_id as string;
  const hourAgo = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await admin.from("captures").select("id", { count: "exact", head: true }).eq("user_id", userId).gte("created_at", hourAgo);
  if ((count ?? 0) >= 60) return reply("That's a lot at once. Try again in a bit.", 429);
  await admin.from("api_tokens").update({ last_used_at: new Date().toISOString() }).eq("id", tok.id);

  const { data: profile } = await admin.from("profiles").select("home").eq("user_id", userId).maybeSingle();

  if (profile?.home === "lists") {
    const { data: sections } = await admin.from("list_sections").select("id, title").eq("user_id", userId).order("sort");
    let secs = sections ?? [];
    if (!secs.length) {
      const { data: created } = await admin.from("list_sections").insert({ user_id: userId, title: "To do this week", color: "blue", sort: 10 }).select("id, title");
      secs = created ?? [];
    }
    const { section, items } = routeCapture(text, secs);
    if (!section || !items.length) return reply("I didn't catch anything to add.", 400);
    const { data: last } = await admin.from("list_items").select("sort").eq("section_id", section.id).order("sort", { ascending: false }).limit(1);
    const base = last?.[0]?.sort ?? 0;
    const { error } = await admin
      .from("list_items")
      .insert(items.map((t, i) => ({ user_id: userId, section_id: section.id, text: t, sort: base + (i + 1) * 10 })));
    if (error) return reply("Couldn't save that. Try again.", 500);
    await admin.from("captures").insert({ user_id: userId, text, processed_at: new Date().toISOString() });
    const what = items.length === 1 ? items[0] : `${items.length} items`;
    return reply(`Added ${what} to ${section.title}.`);
  }

  const { error } = await admin.from("captures").insert({ user_id: userId, text });
  if (error) return reply("Couldn't save that. Try again.", 500);
  return reply("Got it. It's waiting on Today for you to organize.");
}
