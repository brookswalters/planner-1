"use client";
import { strToU8, zipSync } from "fflate";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { BACKUP_TABLES, toCsv } from "@/lib/backup";
import { supabaseBrowser } from "@/lib/supabase/client";
import { lastKey, num } from "./backupStore";

const PAGE = 1000;

/** Fetch every table you can see (RLS keeps it to yours) and save one zip: data.json plus a CSV per table. */
export async function downloadBackup(userId: string, today: string, onProgress: (s: string) => void) {
  const sb = supabaseBrowser();
  const tables: Record<string, Record<string, unknown>[]> = {};
  let i = 0;
  for (const t of BACKUP_TABLES) {
    onProgress(`Reading ${t.replace(/_/g, " ")} (${++i} of ${BACKUP_TABLES.length})…`);
    const rows: Record<string, unknown>[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await sb.from(t).select("*").range(from, from + PAGE - 1);
      if (error) break; // a part you haven't set up yet
      rows.push(...((data ?? []) as Record<string, unknown>[]));
      if (!data || data.length < PAGE) break;
    }
    if (rows.length) tables[t] = rows;
  }
  onProgress("Packing…");
  const files: Record<string, Uint8Array> = {
    "data.json": strToU8(JSON.stringify({ app: "Life Hub", exported_at: new Date().toISOString(), user_id: userId, tables }, null, 1)),
    "README.txt": strToU8(
      "Life Hub backup.\n\ndata.json has every table; csv/ has one spreadsheet per table.\nPhotos and files (memories, pencil pages, documents) stay in your account; their paths are listed in the data.\nKeep this file somewhere private: it has your money, health and journal entries.\n",
    ),
  };
  for (const [t, rows] of Object.entries(tables)) files[`csv/${t}.csv`] = strToU8(toCsv(rows));
  const zip = zipSync(files, { level: 6 });
  const url = URL.createObjectURL(new Blob([zip as BlobPart], { type: "application/zip" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `life-hub-backup-${today}.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  localStorage.setItem(lastKey(userId), String(Date.now()));
  return Object.values(tables).reduce((n, r) => n + r.length, 0);
}

/** Settings → Your data: download everything, and when you last did. */
export function BackupCard() {
  const { userId, today } = useData();
  const [last, setLast] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => {
    if (!userId) return;
    const t = setTimeout(() => setLast(num(lastKey(userId))), 0);
    return () => clearTimeout(t);
  }, [userId]);
  const go = async () => {
    if (!userId) return;
    setDone(null);
    try {
      const n = await downloadBackup(userId, today, setBusy);
      setLast(Date.now());
      setDone(`Saved ${n.toLocaleString("en-US")} rows.`);
    } catch (e) {
      setDone(`Couldn't make the backup: ${(e as Error).message}`);
    } finally {
      setBusy(null);
    }
  };
  return (
    <section id="backup" className="card space-y-2 p-4" aria-label="Your data">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">Your data</h2>
      <p className="text-sm text-stone-600 dark:text-stone-300">
        Download everything as one zip: a JSON file with every table and a spreadsheet (CSV) for each. Keep it somewhere private, since it has your money, health and journal.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" onClick={go} disabled={!!busy}>
          {busy ? "Working…" : "Download everything"}
        </button>
        <span className="text-sm text-stone-500" role="status">
          {busy ?? done ?? (last ? `Last download on this device: ${new Date(last).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}` : "Not downloaded on this device yet.")}
        </span>
      </div>
      <p className="text-xs text-stone-500">Made in your browser. Nothing is sent anywhere. Today reminds you once a month.</p>
    </section>
  );
}
