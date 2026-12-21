"use client";
import { useCallback, useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { Sheet } from "@/components/Sheet";
import { shrinkPhoto } from "@/components/memories/useMemories";
import { DOC_KINDS, docLine, docState, kindOf, longish, type Doc, type DocKind } from "@/lib/documents";
import { money } from "@/lib/money";
import { REMINDS, RENEW_PRESETS, REPEATS, upcomingRenewals } from "@/lib/renewals";
import { supabaseBrowser } from "@/lib/supabase/client";
import { RenewalsCard } from "./RenewalsCard";
import { renewDoc, undoRenew } from "./renew";

const BUCKET = "documents";
const TONE = {
  expired: "text-red-700 dark:text-red-400",
  soon: "text-amber-700 dark:text-amber-400",
  ok: "text-stone-500",
  none: "text-stone-500",
};

/** Warranties, receipts, manuals, IDs and insurance: what you have, when it runs out, and the file itself. */
export function DocumentsView() {
  const [supabase] = useState(supabaseBrowser);
  const { userId, today } = useData();
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [ready, setReady] = useState(true);
  const [edit, setEdit] = useState<Doc | "new" | null>(null);
  const [q, setQ] = useState("");
  const [preset, setPreset] = useState<(typeof RENEW_PRESETS)[number] | null>(null);
  const [undo, setUndo] = useState<{ id: string; title: string; before: { expires_on: string; renewed_on: string | null }; after: { expires_on: string } } | null>(null);
  const [renewErr, setRenewErr] = useState<string | null>(null);
  const [quick, setQuick] = useState(false);

  const load = useCallback(async () => {
    if (!userId) return;
    const { data, error } = await supabase.from("documents").select("*").order("expires_on", { ascending: true, nullsFirst: false }).order("title");
    if (error && /documents/.test(error.message)) return setReady(false);
    setDocs(((data ?? []) as Doc[]).map((d) => ({ ...d, amount: d.amount == null ? null : Number(d.amount) })));
  }, [supabase, userId]);
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const open = async (d: Doc) => {
    if (!d.file_path) return;
    // Open the tab now (Safari blocks it after an await), then point it at the signed link.
    const w = window.open("", "_blank");
    const { data } = await supabase.storage.from(BUCKET).createSignedUrl(d.file_path, 300);
    if (data?.signedUrl) {
      if (w) w.location.href = data.signedUrl;
      else location.href = data.signedUrl;
    } else w?.close();
  };

  const renew = async (d: Doc) => {
    setRenewErr(null);
    try {
      const r = await renewDoc(supabase, d, today);
      if (r) setUndo({ id: d.id, title: d.title, before: r.before, after: r.after });
      await load();
    } catch (e) {
      setRenewErr((e as Error).message);
    }
  };
  const addPreset = (p: (typeof RENEW_PRESETS)[number] | null) => {
    setPreset(p);
    setEdit("new");
  };

  if (!ready)
    return (
      <div className="mx-auto max-w-3xl">
        <h1 className="mb-2 text-2xl font-bold tracking-tight md:text-3xl">Warranties &amp; documents</h1>
        <p className="card p-4">
          One step first: run <code>supabase/migrations/20270116000000_habits_routines_docs.sql</code> in Supabase.
        </p>
      </div>
    );

  const shown = (docs ?? []).filter((d) => !q.trim() || `${d.title} ${d.notes ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()));
  const upcoming = new Set(upcomingRenewals(docs ?? [], [], today).map((r) => r.doc?.id));
  // The Renewals card covers what runs out this year; this keeps what it doesn't (long-expired IDs, say).
  const attention = shown.filter((d) => !upcoming.has(d.id) && ["soon", "expired"].includes(docState(d, today).state) && !(d.kind === "warranty" && docState(d, today).state === "expired"));
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header className="flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Warranties &amp; documents</h1>
          <p className="text-sm text-stone-500">Private to you. Files are stored only in your account and never sent to Claude.</p>
        </div>
        <button className="btn-primary" onClick={() => addPreset(null)}>
          + Add
        </button>
      </header>
      {(docs?.length ?? 0) > 5 && <input className="input w-full" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search documents" />}
      {docs && docs.length === 0 && (
        <p className="card p-4 text-stone-600 dark:text-stone-300">
          Snap a receipt or warranty card when you buy something, and add your passport and license dates. Anything running out shows on Bills &amp; renewals a month ahead (four months for IDs, six for a passport).
        </p>
      )}
      {undo && (
        <p className="card flex flex-wrap items-center gap-2 p-3 text-sm" role="status">
          <span className="flex-1">
            {undo.title} renewed. Next one: {longish(undo.after.expires_on)}.
          </span>
          <button
            className="btn-ghost min-h-10 px-2 text-sm"
            onClick={async () => {
              await undoRenew(supabase, undo.id, undo.before);
              setUndo(null);
              await load();
            }}
          >
            Undo
          </button>
        </p>
      )}
      {renewErr && <p className="text-sm text-red-600">{renewErr}</p>}
      {docs && <RenewalsCard docs={docs} onRenew={renew} onEdit={setEdit} />}
      {docs && (
        <section className="card p-4" aria-label="Quick add">
          {docs.length > 0 && !quick ? (
            <button className="w-full text-left text-sm font-semibold" onClick={() => setQuick(true)} aria-expanded={false}>
              + Quick add something that runs out
            </button>
          ) : (
            <>
              <p className="text-sm font-semibold">Things that run out</p>
              <p className="mb-2 text-sm text-stone-500">Add the date once; it repeats, and you get a heads-up when it&apos;s time to renew.</p>
              <div className="flex flex-wrap gap-2">
                {RENEW_PRESETS.filter((p) => !docs.some((d) => d.title.toLowerCase() === p.title.toLowerCase())).map((p) => (
                  <button key={p.title} className="btn-outline min-h-10 px-3 text-sm" onClick={() => addPreset(p)}>
                    + {p.title}
                  </button>
                ))}
              </div>
            </>
          )}
        </section>
      )}
      {attention.length > 0 && <List title="Needs attention" docs={attention} today={today} onEdit={setEdit} onOpen={open} />}
      {DOC_KINDS.map((k) => {
        const list = shown.filter((d) => d.kind === k.id && !attention.includes(d));
        return list.length ? <List key={k.id} title={`${k.emoji} ${k.label}`} docs={list} today={today} onEdit={setEdit} onOpen={open} /> : null;
      })}
      {edit && (
        <DocSheet
          doc={edit === "new" ? null : edit}
          preset={edit === "new" ? preset : null}
          onClose={() => {
            setEdit(null);
            setPreset(null);
          }}
          onSaved={load}
        />
      )}
    </div>
  );
}

function List({ title, docs, today, onEdit, onOpen }: { title: string; docs: Doc[]; today: string; onEdit: (d: Doc) => void; onOpen: (d: Doc) => void }) {
  return (
    <section className="card p-0" aria-label={title}>
      <h2 className="px-4 pb-1 pt-3 text-sm font-semibold uppercase tracking-wide text-stone-500">{title}</h2>
      <ul className="divide-y divide-stone-100 dark:divide-stone-800">
        {docs.map((d) => {
          const st = docState(d, today);
          return (
            <li key={d.id} className="flex min-h-14 items-center gap-2 px-4 py-2">
              <button className="min-w-0 flex-1 text-left" onClick={() => onEdit(d)} aria-label={`Edit ${d.title}`}>
                <span className="block truncate font-medium">
                  <span aria-hidden>{kindOf(d.kind).emoji} </span>
                  {d.title}
                </span>
                <span className={`block truncate text-sm ${TONE[st.state]}`}>
                  {[d.expires_on ? docLine(d, today) : "", d.bought_on ? `Bought ${longish(d.bought_on)}` : "", d.amount != null ? money(d.amount) : ""].filter(Boolean).join(" · ") || "No dates"}
                </span>
              </button>
              {d.file_path && (
                <button className="btn-outline min-h-10 shrink-0 px-3 text-sm" onClick={() => onOpen(d)} aria-label={`Open the file for ${d.title}`}>
                  {d.file_type === "application/pdf" ? "PDF" : "Photo"}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function DocSheet({ doc, preset, onClose, onSaved }: { doc: Doc | null; preset: (typeof RENEW_PRESETS)[number] | null; onClose: () => void; onSaved: () => void }) {
  const [supabase] = useState(supabaseBrowser);
  const { userId } = useData();
  const [kind, setKind] = useState<DocKind>(doc?.kind ?? preset?.kind ?? "warranty");
  const [title, setTitle] = useState(doc?.title ?? preset?.title ?? "");
  const [repeat, setRepeat] = useState<number | null>(doc ? (doc.renew_months ?? null) : (preset?.months ?? null));
  const [remind, setRemind] = useState<number | null>(doc?.remind_days ?? null);
  const [bought, setBought] = useState(doc?.bought_on ?? "");
  const [expires, setExpires] = useState(doc?.expires_on ?? "");
  const [amount, setAmount] = useState(doc?.amount != null ? String(doc.amount) : "");
  const [notes, setNotes] = useState(doc?.notes ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [dropFile, setDropFile] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const save = async () => {
    if (!title.trim()) return setErr("Give it a name.");
    setBusy(true);
    setErr(null);
    let file_path = dropFile ? null : (doc?.file_path ?? null);
    let file_type = dropFile ? null : (doc?.file_type ?? null);
    try {
      if (file) {
        const pdf = file.type === "application/pdf";
        if (!pdf && !file.type.startsWith("image/")) throw new Error("Pick a photo or a PDF.");
        const blob = pdf ? file : await shrinkPhoto(file, 2400);
        if (blob.size > 15 * 1024 * 1024) throw new Error("That file is over 15 MB.");
        const path = `${userId}/${crypto.randomUUID()}.${pdf ? "pdf" : "jpg"}`;
        const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: pdf ? "application/pdf" : "image/jpeg" });
        if (error) throw new Error(error.message);
        file_path = path;
        file_type = pdf ? "application/pdf" : "image/jpeg";
      }
      const amt = amount.trim() === "" ? null : Number(amount.replace(/[$,]/g, ""));
      if (amt != null && (Number.isNaN(amt) || amt < 0)) throw new Error("The amount should be a number.");
      const row = {
        kind,
        title: title.trim().slice(0, 120),
        bought_on: bought || null,
        expires_on: expires || null,
        amount: amt,
        notes: notes.trim().slice(0, 2000) || null,
        file_path,
        file_type,
        renew_months: kind === "receipt" ? null : repeat,
        remind_days: remind,
      };
      const { error } = doc ? await supabase.from("documents").update(row).eq("id", doc.id) : await supabase.from("documents").insert({ ...row, user_id: userId });
      if (error) throw new Error(error.message);
      // The old file goes once it's replaced or removed.
      if (doc?.file_path && doc.file_path !== file_path) await supabase.storage.from(BUCKET).remove([doc.file_path]);
      onSaved();
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!doc || !confirm(`Delete ${doc.title}${doc.file_path ? " and its file" : ""}?`)) return;
    await supabase.from("documents").delete().eq("id", doc.id);
    if (doc.file_path) await supabase.storage.from(BUCKET).remove([doc.file_path]);
    onSaved();
    onClose();
  };
  const k = kindOf(kind);

  return (
    <Sheet open onClose={onClose} title={doc ? `Edit ${doc.title}` : "Add a document"}>
      <form
        className="space-y-3"
        aria-label="Document"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <select className="input w-full" value={kind} onChange={(e) => setKind(e.target.value as DocKind)} aria-label="Kind">
          {DOC_KINDS.map((x) => (
            <option key={x.id} value={x.id}>
              {x.emoji} {x.one}
            </option>
          ))}
        </select>
        <input
          className="input w-full"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={kind === "id" ? "Passport" : kind === "insurance" ? "Renters insurance" : "Dishwasher"}
          aria-label="Name"
          maxLength={120}
          autoFocus={!doc && !preset}
        />
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-sm">
            <span className="mb-1 block text-stone-500">{kind === "id" ? "Issued" : "Bought"}</span>
            <input type="date" className="input w-full" value={bought} onChange={(e) => setBought(e.target.value)} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-stone-500">{k.dateLabel}</span>
            <input type="date" className="input w-full" value={expires} onChange={(e) => setExpires(e.target.value)} />
          </label>
        </div>
        {kind === "warranty" && bought && (
          <div className="flex flex-wrap items-center gap-2 text-sm" role="group" aria-label="Warranty length">
            <span className="text-stone-500">Lasts</span>
            {[1, 2, 3, 5].map((y) => (
              <button
                type="button"
                key={y}
                className="btn-outline min-h-10 px-3 text-sm"
                onClick={() => {
                  const d = new Date(bought + "T12:00:00Z");
                  d.setUTCFullYear(d.getUTCFullYear() + y);
                  setExpires(d.toISOString().slice(0, 10));
                }}
              >
                {y} yr
              </button>
            ))}
          </div>
        )}
        <div className="grid gap-2 sm:grid-cols-2">
          {kind !== "receipt" && (
            <label className="text-sm">
              <span className="mb-1 block text-stone-500">Renews</span>
              <select className="input w-full" value={repeat ?? ""} onChange={(e) => setRepeat(e.target.value ? Number(e.target.value) : null)}>
                {[...REPEATS, ...(repeat && !REPEATS.some((r) => r.months === repeat) ? [{ months: repeat, label: `Every ${repeat} months` }] : [])].map((r) => (
                  <option key={r.label} value={r.months ?? ""}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="text-sm">
            <span className="mb-1 block text-stone-500">Remind me</span>
            <select className="input w-full" value={remind ?? ""} onChange={(e) => setRemind(e.target.value ? Number(e.target.value) : null)}>
              {[...REMINDS, ...(remind != null && !REMINDS.some((r) => r.days === remind) ? [{ days: remind, label: `${remind} days ahead` }] : [])].map((r) => (
                <option key={r.label} value={r.days ?? ""}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {kind !== "id" && (
          <input className="input w-full" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Price (optional)" aria-label="Price" />
        )}
        <textarea className="input min-h-16 w-full" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Model / serial number, where you bought it, claim phone number" aria-label="Notes" maxLength={2000} />
        <div className="rounded-xl bg-stone-50 p-3 text-sm dark:bg-stone-900">
          {doc?.file_path && !dropFile && !file && (
            <div className="mb-2 flex items-center gap-2">
              <span className="flex-1">A {doc.file_type === "application/pdf" ? "PDF" : "photo"} is saved.</span>
              <button type="button" className="btn-ghost min-h-10 px-2 text-sm text-red-600" onClick={() => setDropFile(true)}>
                Remove file
              </button>
            </div>
          )}
          <label className="block">
            <span className="mb-1 block text-stone-500">{doc?.file_path && !dropFile ? "Replace with a photo or PDF" : "Photo or PDF (optional)"}</span>
            <input type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} aria-label="Photo or PDF" />
          </label>
        </div>
        {err && <p className="text-sm text-red-600">{err}</p>}
        <div className="flex gap-2">
          {doc && (
            <button type="button" className="btn-ghost text-red-600" onClick={remove}>
              Delete
            </button>
          )}
          <button className="btn-primary flex-1" disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
