// Seeds the owner's two starter goals ("why" left blank on purpose: fill it in the app).
//
//   npx tsx --env-file=.env.local scripts/seed.ts you@example.com
//
// Set SEED_PASSWORD to also create the user if it doesn't exist yet (handy for local dev
// and for the very first setup, since sign-ups can stay disabled in Supabase).
import { createClient } from "@supabase/supabase-js";
import { DEFAULT_SWAPS } from "../lib/goals";
import { todayCT } from "../lib/time";

const email = process.argv[2];
if (!email) {
  console.error("usage: tsx --env-file=.env.local scripts/seed.ts <email>");
  process.exit(1);
}

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function findUser(): Promise<string | null> {
  for (let page = 1; page < 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const hit = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    if (hit) return hit.id;
    if (data.users.length < 200) return null;
  }
  return null;
}

async function main() {
  let userId = await findUser();
  if (!userId) {
    const password = process.env.SEED_PASSWORD;
    if (!password) throw new Error(`No user ${email}. Sign up first, or set SEED_PASSWORD to create one.`);
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error) throw error;
    userId = data.user.id;
    console.log("created user", email);
  }

  const { data: existing } = await admin.from("goals").select("name").eq("user_id", userId);
  const have = new Set((existing ?? []).map((g) => g.name));
  const rows = ["No betting", "No weed"]
    .filter((name) => !have.has(name))
    .map((name) => ({ user_id: userId, name, kind: "quit", started_on: todayCT(), why: null, swaps: DEFAULT_SWAPS }));

  if (rows.length) {
    const { error } = await admin.from("goals").insert(rows);
    if (error) throw error;
  }
  console.log(rows.length ? `seeded: ${rows.map((r) => r.name).join(", ")}` : "goals already there");
}

main().catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
