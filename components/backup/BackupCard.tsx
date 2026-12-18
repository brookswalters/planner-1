"use client";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { type Backup, BACKUP_TABLES, parseBackup, restoreOrder, rowsToRestore, toCsv } from "@/lib/backup";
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

/** Open a backup zip (or its data.json) picked on this device. */
export async function readBackupFile(file: File): Promise<Backup> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    let files: Record<string, Uint8Array>;
    try {
      files = unzipSync(bytes, { filter: (f) => f.name === "data.json" });
    } catch {
      throw new Error("That zip couldn't be opened.");
    }
    if (!files["data.json"]) throw new Error("That zip has no data.json, so it isn't a Life Hub backup.");
    return parseBackup(strFromU8(files["data.json"]));
  }
  return parseBackup(strFromU8(bytes));
}

const BATCH = 500;

/** Add back every row the backup has and your account doesn't. Never changes or deletes a row you already have. */
export async function restoreBackup(b: Backup, userId: string, onProgress: (s: string) => void) {
  const sb = supabaseBrowser();
  const order = restoreOrder();
  let added = 0;
  let failed = 0;
  let i = 0;
  for (const t of order) {
    i++;
    const rows = rowsToRestore(b, t, userId);
    if (!rows.length) continue;
    onProgress(`Restoring ${t.replace(/_/g, " ")} (${i} of ${order.length})…`);
    for (let from = 0; from < rows.length; from += BATCH) {
      const part = rows.slice(from, from + BATCH);
      const { error, count } = await sb.from(t).upsert(part, { ignoreDuplicates: true, count: "exact" });
      if (!error) {
        added += count ?? 0;
        continue;
      }
      // One bad row fails the whole batch: go one by one so the rest still come back.
      for (const r of part) {
        const one = await sb.from(t).upsert(r, { ignoreDuplicates: true, count: "exact" });
        if (one.error) failed++;
        else added += one.count ?? 0;
      }
    }
  }
  return { added, failed };
}

const fmtDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "an unknown date";

/** Settings → Your data: download everything, and when you last did. */
export function BackupCard() {
  const { userId, today, refresh } = useData();
  const [last, setLast] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [picked, setPicked] = useState<Backup | null>(null);
  const [rBusy, setRBusy] = useState<string | null>(null);
  const [rDone, setRDone] = useState<string | null>(null);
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
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setRDone(null);
    try {
      setPicked(await readBackupFile(file));
    } catch (e) {
      setPicked(null);
      setRDone((e as Error).message);
    }
  };
  const restore = async () => {
    if (!userId || !picked) return;
    setRDone(null);
    try {
      const { added, failed } = await restoreBackup(picked, userId, setRBusy);
      setPicked(null);
      setRDone(
        added || failed
          ? `Added back ${added.toLocaleString("en-US")} rows.${failed ? ` ${failed.toLocaleString("en-US")} couldn't be added (they point at something that's gone).` : ""}`
          : "Nothing was missing. Everything in the backup is already here.",
      );
      refresh();
    } catch (e) {
      setRDone(`Couldn't restore: ${(e as Error).message}`);
    } finally {
      setRBusy(null);
    }
  };
  const total = picked ? Object.values(picked.tables).reduce((n, r) => n + (r?.length ?? 0), 0) : 0;
  return (
    <section id="backup" className="card space-y-2 p-4" aria-label="Your data">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">Your data</h2>
      <p className="text-sm text-stone-600 dark:text-stone-300">
        Download everything as one zip: a JSON file with every table and a spreadsheet (CSV) for each. Keep it somewhere private, since it has your money, health and journal.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" onClick={go} disabled={!!busy || !!rBusy}>
          {busy ? "Working…" : "Download everything"}
        </button>
        <span className="text-sm text-stone-500" role="status">
          {busy ?? done ?? (last ? `Last download on this device: ${new Date(last).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}` : "Not downloaded on this device yet.")}
        </span>
      </div>
      <p className="text-xs text-stone-500">Made in your browser. Nothing is sent anywhere. Today reminds you once a month.</p>
      <div className="border-t border-stone-200 pt-3 dark:border-stone-700">
        <h3 className="text-sm font-semibold">Restore from a backup</h3>
        <p className="text-sm text-stone-600 dark:text-stone-300">
          Adds back anything in the backup that&apos;s missing here. It never changes or deletes what you already have. Photos and files aren&apos;t in the zip.
        </p>
        {picked ? (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="text-sm">
              Backup from {fmtDate(picked.exportedAt)} · {total.toLocaleString("en-US")} rows
            </span>
            <button className="btn-primary" onClick={restore} disabled={!!rBusy || !!busy}>
              {rBusy ? "Restoring…" : "Add back what's missing"}
            </button>
            <button className="btn-ghost" onClick={() => setPicked(null)} disabled={!!rBusy}>
              Cancel
            </button>
          </div>
        ) : (
          <label className="btn-outline mt-2 inline-flex cursor-pointer">
            Choose a backup file…
            <input
              type="file"
              accept=".zip,.json,application/zip,application/json"
              className="sr-only"
              aria-label="Backup file to restore"
              onChange={(e) => {
                void pick(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
        )}
        {(rBusy || rDone) && (
          <p className="mt-2 text-sm text-stone-500" role="status">
            {rBusy ?? rDone}
          </p>
        )}
      </div>
    </section>
  );
}
