"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { longish, type Doc } from "@/lib/documents";
import { passportNote, stage, upcomingRenewals, type Renewal, type Trip } from "@/lib/renewals";
import { supabaseBrowser } from "@/lib/supabase/client";
import { renewDoc } from "./renew";


const seenKey = (uid: string) => `lifehub:renew-seen:${uid}`;
const NOT_RENEWABLE = new Set(["warranty", "receipt", "manual"]);

function readSeen(uid: string): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(seenKey(uid)) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}

function tileLine(r: Renewal) {
  if (r.days < 0) return `Ran out ${-r.days} day${r.days === -1 ? "" : "s"} ago`;
  if (r.days === 0) return `${r.what} today`;
  if (r.days <= 60) return `${r.what} in ${r.days} day${r.days === 1 ? "" : "s"}`;
  return `${r.what} ${longish(r.day)}`;
}

type Row = { key: string; seen: string; title: string; line: string; doc?: Doc };

/**
 * Today: IDs, insurance, memberships and the like when they enter their reminder window, once more two weeks out,
 * and once they've run out. "Got it" hides a row until its next stage. Counts and dates only, no amounts.
 */
export function RenewalsTile() {
  const { userId, today } = useData();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    const sb = supabaseBrowser();
    const [d, t] = await Promise.all([
      sb.from("documents").select("id, kind, title, expires_on, renew_months, remind_days, renewed_on").not("expires_on", "is", null),
      sb.from("trips").select("id, destination, start_on, end_on").gte("start_on", today),
    ]);
    if (d.error) return setRows([]);
    const docs = (d.data ?? []) as Doc[];
    const seen = readSeen(userId);
    const out: Row[] = [];
    const pn = passportNote(docs, (t.data ?? []) as Trip[], today);
    if (pn && seen[`pt:${pn.passport.id}`] !== `${pn.passport.expires_on}:${pn.trips.length}`)
      out.push({ key: `pt:${pn.passport.id}`, seen: `${pn.passport.expires_on}:${pn.trips.length}`, title: pn.title, line: `Runs out ${longish(pn.passport.expires_on!)}; many countries want 6 months past your trip` });
    for (const r of upcomingRenewals(docs, [], today)) {
      const s = stage(r);
      if (!s || !r.doc || (NOT_RENEWABLE.has(r.doc.kind) && !r.doc.renew_months)) continue;
      const mark = `${r.day}:${s}`;
      if (seen[r.key] === mark) continue;
      out.push({ key: r.key, seen: mark, title: r.title, line: tileLine(r), doc: r.doc });
    }
    setRows(out);
  }, [userId, today]);
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  if (!rows?.length || !userId) return null;
  const gotIt = (r: Row) => {
    const seen = readSeen(userId);
    seen[r.key] = r.seen;
    localStorage.setItem(seenKey(userId), JSON.stringify(seen));
    setRows((rs) => (rs ?? []).filter((x) => x.key !== r.key));
  };
  const shown = rows.slice(0, 3);
  return (
    <section className="card p-4" aria-label="Renewals">
      <p className="font-semibold">Time to renew</p>
      <ul className="mt-1 space-y-2">
        {shown.map((r) => (
          <li key={r.key} className="flex flex-wrap items-center gap-2">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{r.title}</p>
              <p className="text-sm text-stone-500">{r.line}</p>
            </div>
            {r.doc?.renew_months ? (
              <button
                className="btn-outline min-h-10 px-3 text-sm"
                disabled={busy === r.key}
                aria-label={`Renewed ${r.title}`}
                onClick={async () => {
                  setBusy(r.key);
                  try {
                    await renewDoc(supabaseBrowser(), r.doc!, today);
                    await load();
                  } finally {
                    setBusy(null);
                  }
                }}
              >
                Renewed ✓
              </button>
            ) : null}
            <button className="btn-ghost min-h-10 px-2 text-sm" onClick={() => gotIt(r)} aria-label={`Got it: ${r.title}`}>
              Got it
            </button>
          </li>
        ))}
      </ul>
      <Link className="mt-2 inline-block text-sm text-stone-500 underline" href="/documents">
        {rows.length > shown.length ? `See all ${rows.length}` : "Documents"}
      </Link>
    </section>
  );
}
