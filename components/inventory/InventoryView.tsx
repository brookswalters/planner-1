"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { Sheet } from "@/components/Sheet";
import { shrinkPhoto } from "@/components/memories/useMemories";
import { longish } from "@/lib/documents";
import { CATEGORIES, byRoom, categoryOf, dollars, inventoryCsv, lineValue, parseValue, roomChoices, totals, type HomeItem, type ItemCategory } from "@/lib/inventory";
import { supabaseBrowser } from "@/lib/supabase/client";

const BUCKET = "documents";
type DocLite = { id: string; kind: string; title: string; amount: number | null; bought_on: string | null };

/** Everything you own, room by room, for insurance: photo, value, serial. Private; never sent to Claude. */
export function InventoryView() {
  const [supabase] = useState(supabaseBrowser);
  const { userId, today } = useData();
  const [items, setItems] = useState<HomeItem[] | null>(null);
  const [docs, setDocs] = useState<DocLite[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [ready, setReady] = useState(true);
  const [edit, setEdit] = useState<HomeItem | { room?: string; from?: DocLite } | null>(null);
  const [q, setQ] = useState("");

  const load = useCallback(async () => {
    if (!userId) return;
    const [i, d] = await Promise.all([
      supabase.from("home_items").select("*").order("created_at"),
      supabase.from("documents").select("id, kind, title, amount, bought_on").in("kind", ["warranty", "receipt", "manual"]).order("bought_on", { ascending: false }),
    ]);
    if (i.error) return setReady(false);
    const list = ((i.data ?? []) as HomeItem[]).map((x) => ({ ...x, value: x.value == null ? null : Number(x.value) }));
    setItems(list);
    setDocs(((d.data ?? []) as DocLite[]).map((x) => ({ ...x, amount: x.amount == null ? null : Number(x.amount) })));
    const paths = list.map((x) => x.photo_path).filter((p): p is string => !!p);
    if (paths.length) {
      const { data } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 3600);
      const out: Record<string, string> = {};
      for (const x of data ?? []) if (x.signedUrl && x.path) out[x.path] = x.signedUrl;
      setUrls(out);
    }
  }, [supabase, userId]);
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  if (!ready)
    return (
      <div className="mx-auto max-w-3xl">
        <h1 className="mb-2 text-2xl font-bold tracking-tight md:text-3xl">Home inventory</h1>
        <p className="card p-4">
          One step first: run <code>supabase/migrations/20270210000000_home_inventory.sql</code> in Supabase.
        </p>
      </div>
    );
  if (!items) return <p className="mx-auto max-w-3xl text-stone-500">Loading…</p>;

  const needle = q.trim().toLowerCase();
  const shown = needle ? items.filter((i) => `${i.name} ${i.room} ${i.brand ?? ""} ${i.serial ?? ""} ${i.notes ?? ""}`.toLowerCase().includes(needle)) : items;
  const groups = byRoom(shown);
  const t = totals(items);
  const linked = new Set(items.map((i) => i.document_id).filter(Boolean));
  const fromDocs = docs.filter((d) => !linked.has(d.id) && d.kind !== "manual").slice(0, 8);

  const download = () => {
    const blob = new Blob([inventoryCsv(items)], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `home-inventory-${today}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <div className="print-area mx-auto max-w-3xl space-y-4">
      <header className="flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Home inventory</h1>
          <p className="text-sm text-stone-500 print:hidden">What you own, room by room, for insurance. Private to you; never sent to Claude.</p>
          <p className="hidden text-sm print:block">As of {longish(today)}</p>
        </div>
        <button className="btn-primary print:hidden" onClick={() => setEdit({})}>
          + Add item
        </button>
      </header>

      {items.length > 0 && (
        <section className="card p-4" aria-label="Inventory total">
          <p className="text-3xl font-bold tnum">{dollars(t.value)}</p>
          <p className="text-sm text-stone-500">
            {t.count} item{t.count === 1 ? "" : "s"} in {byRoom(items).length} room{byRoom(items).length === 1 ? "" : "s"}
          </p>
          {(t.noValue > 0 || t.noPhoto > 0 || t.noSerial > 0) && (
            <ul className="mt-2 space-y-0.5 text-sm text-amber-800 print:hidden dark:text-amber-300">
              {t.noValue > 0 && <li>{t.noValue} without a value</li>}
              {t.noPhoto > 0 && <li>{t.noPhoto} without a photo</li>}
              {t.noSerial > 0 && <li>{t.noSerial} pricier item{t.noSerial === 1 ? "" : "s"} without a serial number</li>}
            </ul>
          )}
          <div className="mt-3 flex flex-wrap gap-2 print:hidden">
            <button className="btn-outline" onClick={download}>
              Download CSV
            </button>
            <button className="btn-outline" onClick={() => window.print()}>
              🖨️ Print or save as PDF
            </button>
          </div>
        </section>
      )}

      {items.length === 0 && (
        <section className="card space-y-2 p-4">
          <p className="font-semibold">Start with one room</p>
          <p className="text-sm text-stone-600 dark:text-stone-300">
            Walk through with your phone: snap a photo of each thing worth over about $100, add a rough value, and the serial number for electronics. If there&apos;s ever a fire, flood or break-in,
            this is the list your insurance will ask for.
          </p>
        </section>
      )}

      {fromDocs.length > 0 && (
        <section className="card p-4 print:hidden" aria-label="From Documents">
          <p className="text-sm font-semibold">From your receipts & warranties</p>
          <p className="mb-2 text-sm text-stone-500">Add them here with the price and date already filled in.</p>
          <div className="flex flex-wrap gap-2">
            {fromDocs.map((d) => (
              <button key={d.id} className="btn-outline min-h-10 px-3 text-sm" onClick={() => setEdit({ from: d })}>
                + {d.title}
                {d.amount != null ? ` (${dollars(d.amount)})` : ""}
              </button>
            ))}
          </div>
        </section>
      )}

      {items.length > 6 && <input className="input w-full print:hidden" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search items, brands, serial numbers" aria-label="Search inventory" />}

      {groups.map((g) => (
        <section key={g.room} className="card p-0" aria-label={g.room}>
          <div className="flex items-baseline justify-between px-4 pb-1 pt-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">{g.room}</h2>
            <span className="tnum text-sm text-stone-500">{dollars(g.total)}</span>
          </div>
          <ul className="divide-y divide-stone-100 dark:divide-stone-800">
            {g.items.map((i) => (
              <li key={i.id} className="flex min-h-16 items-center gap-3 px-4 py-2">
                {i.photo_path && urls[i.photo_path] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={urls[i.photo_path]} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" />
                ) : (
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-stone-100 text-xl dark:bg-stone-800" aria-hidden>
                    {categoryOf(i.category).emoji}
                  </span>
                )}
                <button className="min-w-0 flex-1 text-left" onClick={() => setEdit(i)} aria-label={`Edit ${i.name}`}>
                  <span className="block truncate font-medium">
                    {i.name}
                    {i.quantity > 1 ? ` ×${i.quantity}` : ""}
                  </span>
                  <span className="block truncate text-sm text-stone-500">{[i.brand, i.serial ? `SN ${i.serial}` : "", i.bought_on ? `Bought ${longish(i.bought_on)}` : ""].filter(Boolean).join(" · ") || categoryOf(i.category).label}</span>
                </button>
                <span className="tnum shrink-0 text-sm">{i.value == null ? <span className="text-stone-400">No value</span> : dollars(lineValue(i))}</span>
              </li>
            ))}
          </ul>
          <button className="btn-ghost w-full rounded-t-none text-sm print:hidden" onClick={() => setEdit({ room: g.room })}>
            + Add to {g.room}
          </button>
        </section>
      ))}
      {needle && groups.length === 0 && <p className="text-stone-500">Nothing matches “{q}”.</p>}

      {edit && <ItemSheet key={"id" in edit ? edit.id : `new:${edit.room ?? ""}:${edit.from?.id ?? ""}`} item={"id" in edit ? edit : null} start={"id" in edit ? {} : edit} rooms={roomChoices(items)} docs={docs} onClose={() => setEdit(null)} onSaved={load} onAnother={(room) => setEdit({ room })} />}
      <p className="text-center text-sm text-stone-500 print:hidden">
        Receipts and warranties live in <Link href="/documents">Documents</Link>.
      </p>
    </div>
  );
}

function ItemSheet({
  item,
  start,
  rooms,
  docs,
  onClose,
  onSaved,
  onAnother,
}: {
  item: HomeItem | null;
  start: { room?: string; from?: DocLite };
  rooms: string[];
  docs: DocLite[];
  onClose: () => void;
  onSaved: () => Promise<void> | void;
  onAnother: (room: string) => void;
}) {
  const [supabase] = useState(supabaseBrowser);
  const { userId } = useData();
  const from = start.from;
  const [name, setName] = useState(item?.name ?? from?.title ?? "");
  const [room, setRoom] = useState(item?.room ?? start.room ?? "");
  const [category, setCategory] = useState<ItemCategory>(item?.category ?? (from ? "appliances" : "other"));
  const [value, setValue] = useState(item?.value != null ? String(item.value) : from?.amount != null ? String(from.amount) : "");
  const [qty, setQty] = useState(String(item?.quantity ?? 1));
  const [bought, setBought] = useState(item?.bought_on ?? from?.bought_on ?? "");
  const [brand, setBrand] = useState(item?.brand ?? "");
  const [serial, setSerial] = useState(item?.serial ?? "");
  const [notes, setNotes] = useState(item?.notes ?? "");
  const [docId, setDocId] = useState(item?.document_id ?? from?.id ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [dropPhoto, setDropPhoto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const save = async (another: boolean) => {
    if (!name.trim()) return setErr("Give it a name.");
    const v = parseValue(value);
    if (v === undefined) return setErr("The value should be a number, like 450.");
    const n = Math.round(Number(qty));
    if (!(n >= 1 && n <= 999)) return setErr("How many should be 1 to 999.");
    setBusy(true);
    setErr(null);
    try {
      let photo_path = dropPhoto ? null : (item?.photo_path ?? null);
      if (file) {
        if (!file.type.startsWith("image/")) throw new Error("Pick a photo.");
        const blob = await shrinkPhoto(file, 1600);
        const path = `${userId}/inv-${crypto.randomUUID()}.jpg`;
        const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg" });
        if (error) throw new Error(error.message);
        photo_path = path;
      }
      const row = {
        name: name.trim().slice(0, 120),
        room: room.trim().slice(0, 60) || "Other",
        category,
        value: v,
        quantity: n,
        bought_on: bought || null,
        brand: brand.trim().slice(0, 80) || null,
        serial: serial.trim().slice(0, 120) || null,
        notes: notes.trim().slice(0, 2000) || null,
        photo_path,
        document_id: docId || null,
      };
      const { error } = item ? await supabase.from("home_items").update(row).eq("id", item.id) : await supabase.from("home_items").insert({ ...row, user_id: userId });
      if (error) throw new Error(error.message);
      if (item?.photo_path && item.photo_path !== photo_path) await supabase.storage.from(BUCKET).remove([item.photo_path]);
      await onSaved();
      if (another) onAnother(row.room);
      else onClose();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!item || !confirm(`Remove ${item.name}?`)) return;
    await supabase.from("home_items").delete().eq("id", item.id);
    if (item.photo_path) await supabase.storage.from(BUCKET).remove([item.photo_path]);
    await onSaved();
    onClose();
  };

  return (
    <Sheet open onClose={onClose} title={item ? `Edit ${item.name}` : "Add an item"}>
      <form
        className="space-y-3"
        aria-label="Inventory item"
        onSubmit={(e) => {
          e.preventDefault();
          void save(false);
        }}
      >
        <input className="input w-full" value={name} onChange={(e) => setName(e.target.value)} placeholder="TV, couch, bike, ring…" aria-label="Item" maxLength={120} autoFocus={!item && !from} />
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-sm">
            <span className="mb-1 block text-stone-500">Room</span>
            <input className="input w-full" list="inv-rooms" value={room} onChange={(e) => setRoom(e.target.value)} placeholder="Living room" maxLength={60} />
            <datalist id="inv-rooms">
              {rooms.map((r) => (
                <option key={r} value={r} />
              ))}
            </datalist>
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-stone-500">Kind</span>
            <select className="input w-full" value={category} onChange={(e) => setCategory(e.target.value as ItemCategory)}>
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.emoji} {c.label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-stone-500">Value each (what it&apos;d cost to replace)</span>
            <input className="input w-full" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder="$" />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-stone-500">How many</span>
            <input className="input w-full" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-stone-500">Brand / model</span>
            <input className="input w-full" value={brand} onChange={(e) => setBrand(e.target.value)} maxLength={80} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-stone-500">Serial number</span>
            <input className="input w-full" value={serial} onChange={(e) => setSerial(e.target.value)} maxLength={120} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-stone-500">Bought</span>
            <input type="date" className="input w-full" value={bought} onChange={(e) => setBought(e.target.value)} />
          </label>
          {docs.length > 0 && (
            <label className="text-sm">
              <span className="mb-1 block text-stone-500">Receipt or warranty</span>
              <select className="input w-full" value={docId} onChange={(e) => setDocId(e.target.value)}>
                <option value="">None</option>
                {docs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <textarea className="input min-h-16 w-full" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Color, size, where it's from" aria-label="Notes" maxLength={2000} />
        <div className="rounded-xl bg-stone-50 p-3 text-sm dark:bg-stone-900">
          {item?.photo_path && !dropPhoto && !file && (
            <div className="mb-2 flex items-center gap-2">
              <span className="flex-1">A photo is saved.</span>
              <button type="button" className="btn-ghost min-h-10 px-2 text-sm text-red-600" onClick={() => setDropPhoto(true)}>
                Remove photo
              </button>
            </div>
          )}
          <label className="block">
            <span className="mb-1 block text-stone-500">{item?.photo_path && !dropPhoto ? "Replace the photo" : "Photo (optional)"}</span>
            <input type="file" accept="image/*" capture="environment" onChange={(e) => setFile(e.target.files?.[0] ?? null)} aria-label="Photo" />
          </label>
        </div>
        {err && <p className="text-sm text-red-600">{err}</p>}
        <div className="flex flex-wrap gap-2">
          {item && (
            <button type="button" className="btn-ghost text-red-600" onClick={remove}>
              Delete
            </button>
          )}
          {!item && (
            <button type="button" className="btn-outline flex-1" disabled={busy} onClick={() => save(true)}>
              Save & add another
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
