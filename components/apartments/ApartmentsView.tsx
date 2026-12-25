"use client";
import { foundLabels, readListingText, type ListingFields } from "@/lib/listing-read";
import { AffordLine, RentCheckCard, useRentCheck, type RentCheck } from "./RentCheck";
import Link from "next/link";
import { useState } from "react";
import { Sheet } from "@/components/Sheet";
import {
  LAUNDRY_LABEL,
  PARKING_LABEL,
  PETS_LABEL,
  STATUSES,
  checkNeeds,
  compareRows,
  dollars,
  isOut,
  monthly,
  moveIn,
  parseMoney,
  parseNum,
  sortListings,
  statusLabel,
  takesFor,
  type AptListing,
  type AptSettings,
  type AptStatus,
  type AptTake,
  type Laundry,
  type Parking,
  type Pets,
  type SortBy,
} from "@/lib/apartments";
import { prettyDateYear } from "@/lib/time";
import { useApartments, type AptApi } from "./useApartments";

const MAX_COMPARE = 4;

export function ApartmentsView() {
  const a = useApartments();
  const rc = useRentCheck(a.userId, a.paired);
  const [edit, setEdit] = useState<Partial<AptListing> | null>(null);
  const [sort, setSort] = useState<SortBy>("rating");
  const [showOut, setShowOut] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [comparing, setComparing] = useState(false);

  if (!a.loaded) return <p className="p-4 text-stone-500">Loading…</p>;
  if (!a.ready)
    return (
      <div className="mx-auto max-w-2xl space-y-2 p-4">
        <h1 className="text-2xl font-bold">Apartment search</h1>
        <p className="text-stone-600 dark:text-stone-400">Run the apartment search SQL in Supabase first, then reload.</p>
      </div>
    );

  const sorted = sortListings(a.listings, a.takes, a.userId, sort);
  const outCount = sorted.filter((l) => isOut(l.status)).length;
  const shown = showOut ? sorted : sorted.filter((l) => !isOut(l.status));
  const pickedListings = picked.map((id) => a.listings.find((l) => l.id === id)).filter((l): l is AptListing => !!l);
  const togglePick = (id: string) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= MAX_COMPARE ? p : [...p, id]));

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 pb-28 md:p-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Apartment search</h1>
        <p className="text-sm text-stone-500">
          {a.paired ? (
            <>🫶 Shared with {a.partner}: you both see every place and each add your own rating, pros and cons.</>
          ) : (
            <>
              Just you for now. Pair up in <Link href="/us" className="underline">Us</Link> and your person sees the same list and adds their own take.
            </>
          )}
        </p>
      </header>

      {(() => {
        const signed = a.listings.find((l) => l.status === "signed");
        return signed ? (
          <Link href={`/moving?from=${signed.id}`} className="card block p-4 hover:bg-stone-50 dark:hover:bg-stone-900">
            <span className="font-semibold">🎉 Signed: {signed.name}</span>
            <span className="block text-sm text-stone-600 dark:text-stone-400">Open the moving plan: a countdown checklist, new-address list, packing and budget →</span>
          </Link>
        ) : null;
      })()}
      <NeedsCard a={a} />
      <RentCheckCard rc={rc} paired={a.paired} />

      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-primary" onClick={() => setEdit({})}>
          + Add a place
        </button>
        {a.listings.length > 1 && (
          <select className="input w-auto!" value={sort} onChange={(e) => setSort(e.target.value as SortBy)} aria-label="Sort places">
            <option value="rating">Best rated</option>
            <option value="cost">Cheapest</option>
            <option value="newest">Newest</option>
          </select>
        )}
        {picked.length >= 2 && (
          <button className="btn-outline" onClick={() => setComparing(true)}>
            Compare {picked.length}
          </button>
        )}
      </div>
      {a.listings.length > 1 && picked.length < 2 && (
        <p className="text-sm text-stone-500">Tick two to {MAX_COMPARE} places to see them side by side.</p>
      )}

      {a.listings.length === 0 ? (
        <div className="card space-y-2 p-4 text-sm text-stone-600 dark:text-stone-400">
          <p>Save the places you like as you find them. Paste a listing and Claude fills in the rent, beds, pets and the rest.</p>
          <p>Then each of you rates it and adds pros and cons, and Compare puts your favorites side by side.</p>
        </div>
      ) : (
        <ul className="space-y-3" aria-label="Places">
          {shown.map((l) => (
            <ListingCard
              key={l.id}
              a={a}
              l={l}
              rc={rc}
              picked={picked.includes(l.id)}
              canPick={picked.includes(l.id) || picked.length < MAX_COMPARE}
              onPick={() => togglePick(l.id)}
              onOpen={() => setEdit(l)}
            />
          ))}
        </ul>
      )}
      {outCount > 0 && (
        <button className="text-sm text-stone-500 underline" onClick={() => setShowOut((s) => !s)}>
          {showOut ? "Hide" : "Show"} {outCount} passed or gone
        </button>
      )}

      <ListingSheet a={a} listing={edit} onClose={() => setEdit(null)} />
      <Sheet open={comparing} onClose={() => setComparing(false)} title="Side by side" wide>
        {comparing && <Compare a={a} list={pickedListings} />}
      </Sheet>
    </div>
  );
}

// ---- what you need ------------------------------------------------------------------------------

function NeedsCard({ a }: { a: AptApi }) {
  const s = a.settings;
  const [open, setOpen] = useState(false);
  const bits = s
    ? [
        s.max_rent != null && `up to ${dollars(s.max_rent)}/mo`,
        s.min_beds != null && `${s.min_beds === 0 ? "studio" : `${s.min_beds}+ bed`}`,
        s.move_by && `by ${prettyDateYear(s.move_by, a.today)}`,
        s.need_pets && "pets",
        s.need_laundry && "laundry",
        s.need_parking && "parking",
        s.max_commute != null && `≤ ${s.max_commute} min commute`,
      ].filter(Boolean)
    : [];
  return (
    <section className="card space-y-2 p-4" aria-label="What you need">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-semibold">What you need</h2>
          <p className="text-sm text-stone-500">{bits.length ? bits.join(" · ") : "Set a budget and must-haves, and each place shows where it falls short."}</p>
        </div>
        <button className="btn-ghost shrink-0" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          {open ? "Close" : bits.length ? "Edit" : "Set up"}
        </button>
      </div>
      {open && <NeedsForm a={a} onDone={() => setOpen(false)} />}
    </section>
  );
}

function NeedsForm({ a, onDone }: { a: AptApi; onDone: () => void }) {
  const s = a.settings;
  const [rent, setRent] = useState(s?.max_rent != null ? String(s.max_rent) : "");
  const [beds, setBeds] = useState(s?.min_beds != null ? String(s.min_beds) : "");
  const [moveBy, setMoveBy] = useState(s?.move_by ?? "");
  const [commute, setCommute] = useState(s?.max_commute != null ? String(s.max_commute) : "");
  const [pets, setPets] = useState(s?.need_pets ?? false);
  const [laundry, setLaundry] = useState(s?.need_laundry ?? false);
  const [parking, setParking] = useState(s?.need_parking ?? false);
  const [err, setErr] = useState<string | null>(null);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const row: AptSettings = {
      max_rent: parseMoney(rent),
      min_beds: parseNum(beds),
      move_by: moveBy || null,
      max_commute: parseNum(commute),
      need_pets: pets,
      need_laundry: laundry,
      need_parking: parking,
    };
    const e2 = await a.run((sb) => sb.from("apt_settings").upsert({ ...row, updated_at: new Date().toISOString() }));
    if (e2) setErr(e2);
    else onDone();
  };
  return (
    <form className="space-y-3 pt-1" onSubmit={save}>
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-sm">
          <span className="text-stone-500">Most a month</span>
          <input className="input" inputMode="decimal" value={rent} onChange={(e) => setRent(e.target.value)} placeholder="Rent + fees" />
        </label>
        <label className="block text-sm">
          <span className="text-stone-500">Bedrooms, at least</span>
          <input className="input" inputMode="decimal" value={beds} onChange={(e) => setBeds(e.target.value)} placeholder="0 = studio" />
        </label>
        <label className="block min-w-0 text-sm">
          <span className="text-stone-500">Move by</span>
          <input className="input" type="date" value={moveBy} onChange={(e) => setMoveBy(e.target.value)} />
        </label>
        <label className="block text-sm">
          <span className="text-stone-500">Longest commute (min)</span>
          <input className="input" inputMode="numeric" value={commute} onChange={(e) => setCommute(e.target.value)} />
        </label>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={pets} onChange={(e) => setPets(e.target.checked)} /> Must allow dogs
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={laundry} onChange={(e) => setLaundry(e.target.checked)} /> Laundry
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={parking} onChange={(e) => setParking(e.target.checked)} /> Parking
        </label>
      </div>
      {err && <p className="text-sm text-red-700">{err}</p>}
      <button className="btn-primary">Save</button>
    </form>
  );
}

// ---- a place ------------------------------------------------------------------------------------

function Stars({ value, label }: { value: number | null; label: string }) {
  return (
    <span className="whitespace-nowrap" aria-label={`${label}: ${value == null ? "not rated" : `${value} of 5`}`}>
      <span className="text-stone-500">{label} </span>
      {value == null ? <span className="text-stone-400">—</span> : <span className="text-amber-500">{"★".repeat(value)}</span>}
    </span>
  );
}

function ListingCard({
  a,
  l,
  rc,
  picked,
  canPick,
  onPick,
  onOpen,
}: {
  a: AptApi;
  l: AptListing;
  rc: RentCheck;
  picked: boolean;
  canPick: boolean;
  onPick: () => void;
  onOpen: () => void;
}) {
  const t = takesFor(a.takes, l.id, a.userId);
  const m = monthly(l);
  const { misses, ask } = checkNeeds(l, a.settings);
  const facts = [
    l.beds != null && (l.beds === 0 ? "Studio" : `${l.beds} bd`),
    l.baths != null && `${l.baths} ba`,
    l.sqft != null && `${l.sqft.toLocaleString("en-US")} sq ft`,
    l.pets && PETS_LABEL[l.pets],
    l.laundry && l.laundry !== "none" && (l.laundry === "unit" ? "W/D in unit" : "Laundry in bldg"),
    l.parking && l.parking !== "none" && PARKING_LABEL[l.parking],
    l.commute_min != null && `${l.commute_min} min commute`,
    l.available_on && `Open ${prettyDateYear(l.available_on, a.today)}`,
  ].filter(Boolean);
  return (
    <li className={`card p-4 ${isOut(l.status) ? "opacity-60" : ""}`}>
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          className="mt-1.5 size-5 shrink-0"
          checked={picked}
          disabled={!canPick}
          onChange={onPick}
          aria-label={`Compare ${l.name}`}
        />
        <button className="min-w-0 flex-1 space-y-1 text-left" onClick={onOpen}>
          <span className="flex items-start justify-between gap-2">
            <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">{l.name}</span>
            <span className="tnum shrink-0 text-right font-semibold">
              {m == null ? "—" : dollars(m)}
              <span className="block text-xs font-normal text-stone-500">{m == null ? "no rent yet" : "a month"}</span>
            </span>
          </span>
          {facts.length > 0 && <span className="block text-sm text-stone-600 dark:text-stone-400">{facts.join(" · ")}</span>}
          {!isOut(l.status) && <AffordLine rc={rc} l={l} />}
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className="rounded bg-stone-100 px-1.5 py-0.5 text-xs font-medium dark:bg-stone-800">{statusLabel(l.status)}</span>
            {l.status === "tour" && l.tour_at && (
              <span className="text-xs text-stone-500">
                {new Date(l.tour_at).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
              </span>
            )}
            <Stars value={t.myRating} label="You" />
            {a.paired && <Stars value={t.theirRating} label={a.partner ?? "Them"} />}
            <span className="text-stone-500">
              👍 {t.pros.length} · 👎 {t.cons.length}
            </span>
          </span>
          {misses.length > 0 && (
            <span className="flex flex-wrap gap-1">
              {misses.map((x) => (
                <span key={x} className="rounded bg-amber-50 px-1.5 py-0.5 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                  {x}
                </span>
              ))}
            </span>
          )}
          {ask.length > 0 && <span className="block text-xs text-stone-500">Ask about: {ask.join(", ")}</span>}
        </button>
      </div>
    </li>
  );
}

// ---- add / edit ---------------------------------------------------------------------------------

type Draft = Record<
  "name" | "url" | "rent" | "fees_month" | "deposit" | "beds" | "baths" | "sqft" | "available_on" | "lease_months" | "pet_rent" | "pet_fee" | "commute_min" | "tour_at" | "notes",
  string
> & { pets: Pets | ""; laundry: Laundry | ""; parking: Parking | ""; status: AptStatus };

const str = (v: number | string | null | undefined) => (v == null ? "" : String(v));
const toLocalInput = (iso: string | null | undefined) => {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const draftOf = (l: Partial<AptListing>): Draft => ({
  name: l.name ?? "",
  url: l.url ?? "",
  rent: str(l.rent),
  fees_month: str(l.fees_month),
  deposit: str(l.deposit),
  beds: str(l.beds),
  baths: str(l.baths),
  sqft: str(l.sqft),
  available_on: l.available_on ?? "",
  lease_months: str(l.lease_months),
  pet_rent: str(l.pet_rent),
  pet_fee: str(l.pet_fee),
  commute_min: str(l.commute_min),
  tour_at: toLocalInput(l.tour_at),
  notes: l.notes ?? "",
  pets: l.pets ?? "",
  laundry: l.laundry ?? "",
  parking: l.parking ?? "",
  status: l.status ?? "saved",
});

function ListingSheet({ a, listing, onClose }: { a: AptApi; listing: Partial<AptListing> | null; onClose: () => void }) {
  return (
    <Sheet open={!!listing} onClose={onClose} title={listing?.id ? listing.name : "Add a place"}>
      {listing && <ListingForm key={listing.id ?? "new"} a={a} listing={listing} onClose={onClose} />}
    </Sheet>
  );
}

function ListingForm({ a, listing, onClose }: { a: AptApi; listing: Partial<AptListing>; onClose: () => void }) {
  const [d, setD] = useState<Draft>(draftOf(listing));
  const [paste, setPaste] = useState("");
  const [link, setLink] = useState("");
  const [opening, setOpening] = useState(false);
  const [reading, setReading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setD({ ...d, [k]: e.target.value });
  const live = listing.id ? a.listings.find((l) => l.id === listing.id) ?? null : null;

  // Put what a read found into the form; keeps your status, commute, notes and tour time, and anything it didn't find.
  const fill = (f: ListingFields) => {
    const next = { ...d };
    const got = draftOf(f as Partial<AptListing>);
    for (const k of Object.keys(got) as (keyof Draft)[]) {
      if (k === "status" || k === "commute_min" || k === "notes" || k === "tour_at") continue;
      if (got[k] !== "") (next as Record<string, string>)[k] = got[k];
    }
    setD(next);
  };
  const said = (found: string[]) => (found.length ? `Found ${found.join(", ")}. Check them, then save.` : "Nothing to fill in from that.");

  const openLink = async () => {
    setOpening(true);
    setMsg(null);
    try {
      const r = await fetch("/api/apartments/link", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: link.trim() }) });
      const j = await r.json();
      if (!r.ok) return setMsg(j.error ?? "Couldn't open that link.");
      fill(j.fields);
      setLink("");
      setMsg(j.note ?? said(j.found));
    } finally {
      setOpening(false);
    }
  };
  const readFree = () => {
    const f = readListingText(paste);
    const found = foundLabels(f);
    fill(f);
    if (found.length) setPaste("");
    setMsg(found.length ? said(found) : "Couldn't pick out the details. Fill them in, or use Claude.");
  };

  const read = async () => {
    setReading(true);
    setMsg(null);
    try {
      const r = await fetch("/api/apartments/parse", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: paste }) });
      const j = await r.json();
      if (!r.ok) return setMsg(j.error ?? "Couldn't read that.");
      setD({ ...draftOf({ ...j, status: d.status }), commute_min: d.commute_min, notes: d.notes, tour_at: d.tour_at });
      setPaste("");
      setMsg("Check the details, then save.");
    } finally {
      setReading(false);
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (d.url && !/^https?:\/\//i.test(d.url.trim())) return setErr("The link should start with https://");
    setBusy(true);
    setErr(null);
    const row = {
      name: d.name.trim(),
      url: d.url.trim() || null,
      rent: parseMoney(d.rent),
      fees_month: parseMoney(d.fees_month),
      deposit: parseMoney(d.deposit),
      beds: parseNum(d.beds),
      baths: parseNum(d.baths),
      sqft: parseNum(d.sqft) == null ? null : Math.round(parseNum(d.sqft)!),
      available_on: d.available_on || null,
      lease_months: parseNum(d.lease_months) == null ? null : Math.round(parseNum(d.lease_months)!),
      pets: d.pets || null,
      pet_rent: parseMoney(d.pet_rent),
      pet_fee: parseMoney(d.pet_fee),
      laundry: d.laundry || null,
      parking: d.parking || null,
      commute_min: parseNum(d.commute_min) == null ? null : Math.round(parseNum(d.commute_min)!),
      status: d.status,
      tour_at: d.tour_at ? new Date(d.tour_at).toISOString() : null,
      notes: d.notes.trim() || null,
      updated_at: new Date().toISOString(),
    };
    const e2 = await a.run((sb) => (listing.id ? sb.from("apt_listings").update(row).eq("id", listing.id) : sb.from("apt_listings").insert(row)));
    setBusy(false);
    if (e2) setErr(e2);
    else onClose();
  };
  const del = async () => {
    const e2 = await a.run((sb) => sb.from("apt_listings").delete().eq("id", listing.id!));
    if (e2) setErr(e2);
    else onClose();
  };

  const m = monthly({ rent: parseMoney(d.rent), fees_month: parseMoney(d.fees_month), pet_rent: parseMoney(d.pet_rent) });
  const mi = moveIn({ rent: parseMoney(d.rent), fees_month: parseMoney(d.fees_month), pet_rent: parseMoney(d.pet_rent), deposit: parseMoney(d.deposit), pet_fee: parseMoney(d.pet_fee) });

  return (
    <div className="space-y-4">
      {live && <Takes a={a} l={live} />}
      <form className="space-y-3" onSubmit={save}>
        {!listing.id && (
          <div className="space-y-2 rounded-xl bg-stone-50 p-3 dark:bg-stone-900">
            <label className="block text-sm">
              <span className="text-stone-600 dark:text-stone-400">Listing link (optional)</span>
              <input
                className="input"
                type="url"
                inputMode="url"
                value={link}
                onChange={(e) => setLink(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (/^https?:\/\//i.test(link.trim())) void openLink();
                  }
                }}
                placeholder="https://…"
              />
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn-outline" disabled={opening || !/^https?:\/\/\S+\.\S+/i.test(link.trim())} onClick={() => void openLink()}>
                {opening ? "Opening…" : "Fill in from link"}
              </button>
              <span className="text-xs text-stone-500">Reads the page itself, no Claude. Some big sites block it.</span>
            </div>
            <label className="block pt-2 text-sm">
              <span className="text-stone-600 dark:text-stone-400">Or paste the listing text</span>
              <textarea
                className="input min-h-24"
                value={paste}
                onChange={(e) => setPaste(e.target.value)}
                placeholder="Copy the page text from Zillow, Apartments.com, an email…"
              />
            </label>
            <div className="flex items-center gap-2">
              <button type="button" className="btn-outline" disabled={paste.trim().length < 20} onClick={readFree}>
                Read it
              </button>
              <button type="button" className="btn-ghost text-sm" disabled={reading || paste.trim().length < 20} onClick={read}>
                {reading ? "Reading…" : "Use Claude"}
              </button>
              <span className="text-xs text-stone-500">Read it is free and stays on your device. Claude reads only what you paste.</span>
            </div>
          </div>
        )}
        {msg && (
          <p className="text-sm text-stone-600 dark:text-stone-400" role="status">
            {msg}
          </p>
        )}
        <label className="block text-sm">
          <span className="text-stone-500">Name or address</span>
          <input className="input" required maxLength={200} value={d.name} onChange={set("name")} />
        </label>
        <label className="block text-sm">
          <span className="text-stone-500">Link</span>
          <input className="input" type="url" inputMode="url" value={d.url} onChange={set("url")} placeholder="https://" />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <Num label="Rent" v={d.rent} on={set("rent")} />
          <Num label="Monthly fees" v={d.fees_month} on={set("fees_month")} hint="Parking, trash, amenity" />
          <Num label="Deposit" v={d.deposit} on={set("deposit")} />
          <Num label="Lease (months)" v={d.lease_months} on={set("lease_months")} />
          <Num label="Bedrooms" v={d.beds} on={set("beds")} hint="0 = studio" />
          <Num label="Baths" v={d.baths} on={set("baths")} />
          <Num label="Square feet" v={d.sqft} on={set("sqft")} />
          <Num label="Commute (min)" v={d.commute_min} on={set("commute_min")} />
          <label className="block min-w-0 text-sm">
            <span className="text-stone-500">Available</span>
            <input className="input" type="date" value={d.available_on} onChange={set("available_on")} />
          </label>
          <label className="block text-sm">
            <span className="text-stone-500">Pets</span>
            <select className="input" value={d.pets} onChange={set("pets")} aria-label="Pets">
              <option value="">Not sure</option>
              {Object.entries(PETS_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          {d.pets && d.pets !== "no" && (
            <>
              <Num label="Pet rent / month" v={d.pet_rent} on={set("pet_rent")} />
              <Num label="Pet fee or deposit" v={d.pet_fee} on={set("pet_fee")} />
            </>
          )}
          <label className="block text-sm">
            <span className="text-stone-500">Laundry</span>
            <select className="input" value={d.laundry} onChange={set("laundry")} aria-label="Laundry">
              <option value="">Not sure</option>
              {Object.entries(LAUNDRY_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="text-stone-500">Parking</span>
            <select className="input" value={d.parking} onChange={set("parking")} aria-label="Parking">
              <option value="">Not sure</option>
              {Object.entries(PARKING_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        </div>
        {m != null && (
          <p className="tnum text-sm text-stone-600 dark:text-stone-400">
            {dollars(m)} a month all in · {dollars(mi)} to move in
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-sm">
            <span className="text-stone-500">Where it stands</span>
            <select className="input" value={d.status} onChange={set("status")} aria-label="Where it stands">
              {STATUSES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          {(d.status === "tour" || d.tour_at) && (
            <label className="block min-w-0 text-sm">
              <span className="text-stone-500">Tour</span>
              <input className="input" type="datetime-local" value={d.tour_at} onChange={set("tour_at")} />
            </label>
          )}
        </div>
        <label className="block text-sm">
          <span className="text-stone-500">Notes</span>
          <textarea className="input min-h-20" maxLength={4000} value={d.notes} onChange={set("notes")} placeholder="Questions to ask, the landlord's name, what the neighborhood felt like…" />
        </label>
        {d.url && /^https?:\/\//i.test(d.url) && (
          <a href={d.url} target="_blank" rel="noreferrer noopener" className="block text-sm underline">
            Open the listing ↗
          </a>
        )}
        {err && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{err}</p>}
        <div className="flex items-center gap-2 pt-1">
          {listing.id && (
            <button type="button" className="btn-ghost text-red-600" onClick={del}>
              Delete
            </button>
          )}
          <button type="button" className="btn-outline ml-auto" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" disabled={busy}>
            {listing.id ? "Save" : "Add"}
          </button>
        </div>
      </form>
    </div>
  );
}

function Num({ label, v, on, hint }: { label: string; v: string; on: (e: React.ChangeEvent<HTMLInputElement>) => void; hint?: string }) {
  return (
    <label className="block text-sm">
      <span className="text-stone-500">{label}</span>
      <input className="input" inputMode="decimal" value={v} onChange={on} placeholder={hint} />
    </label>
  );
}

// ---- each person's take -------------------------------------------------------------------------

function Takes({ a, l }: { a: AptApi; l: AptListing }) {
  const t = takesFor(a.takes, l.id, a.userId);
  const [err, setErr] = useState<string | null>(null);
  const rate = async (n: number) => {
    const mine = t.mine.find((x) => x.kind === "rating");
    const e = await a.run((sb) =>
      mine
        ? mine.rating === n
          ? sb.from("apt_takes").delete().eq("id", mine.id)
          : sb.from("apt_takes").update({ rating: n }).eq("id", mine.id)
        : sb.from("apt_takes").insert({ listing_id: l.id, kind: "rating", rating: n }),
    );
    setErr(e);
  };
  return (
    <section className="space-y-3 rounded-xl border border-stone-200 p-3 dark:border-stone-800" aria-label="Your take">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="text-sm font-medium">Your rating</span>
        <span className="flex">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              className={`px-1 text-2xl leading-none ${t.myRating != null && n <= t.myRating ? "text-amber-500" : "text-stone-300 dark:text-stone-700"}`}
              onClick={() => void rate(n)}
              aria-label={`Rate ${n} of 5`}
              aria-pressed={t.myRating === n}
            >
              ★
            </button>
          ))}
        </span>
        {a.paired && <Stars value={t.theirRating} label={a.partner ?? "Them"} />}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <TakeList a={a} l={l} kind="pro" title="👍 Pros" list={t.pros} />
        <TakeList a={a} l={l} kind="con" title="👎 Cons" list={t.cons} />
      </div>
      {err && <p className="text-sm text-red-700">{err}</p>}
    </section>
  );
}

function TakeList({ a, l, kind, title, list }: { a: AptApi; l: AptListing; kind: "pro" | "con"; title: string; list: AptTake[] }) {
  const [text, setText] = useState("");
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = text.trim();
    if (!v) return;
    const err = await a.run((sb) => sb.from("apt_takes").insert({ listing_id: l.id, kind, text: v.slice(0, 300) }));
    if (!err) setText("");
  };
  return (
    <div className="space-y-1">
      <h3 className="text-sm font-medium">{title}</h3>
      <ul className="space-y-1">
        {list.map((x) => (
          <li key={x.id} className="flex items-start gap-2 text-sm">
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              {x.text}
              {a.paired && <span className="ml-1 text-xs text-stone-500">· {x.user_id === a.userId ? "you" : a.partner}</span>}
            </span>
            {x.user_id === a.userId && (
              <button
                type="button"
                className="shrink-0 px-1 text-stone-400 hover:text-red-600"
                onClick={() => void a.run((sb) => sb.from("apt_takes").delete().eq("id", x.id))}
                aria-label={`Remove “${x.text}”`}
              >
                ×
              </button>
            )}
          </li>
        ))}
      </ul>
      <form className="flex gap-1" onSubmit={add}>
        <input
          className="input py-1.5! text-sm"
          value={text}
          maxLength={300}
          onChange={(e) => setText(e.target.value)}
          placeholder={kind === "pro" ? "Add a pro" : "Add a con"}
          aria-label={kind === "pro" ? "Add a pro" : "Add a con"}
        />
        <button className="btn-outline shrink-0 px-3!" disabled={!text.trim()}>
          Add
        </button>
      </form>
    </div>
  );
}

// ---- side by side -------------------------------------------------------------------------------

function Compare({ a, list }: { a: AptApi; list: AptListing[] }) {
  const rows = compareRows(list, a.takes, a.userId);
  const yesNo = (l: AptListing) => [
    l.pets ? PETS_LABEL[l.pets] : "Pets?",
    l.laundry ? LAUNDRY_LABEL[l.laundry] : "Laundry?",
    l.parking ? PARKING_LABEL[l.parking] : "Parking?",
  ];
  return (
    <div className="space-y-3">
      {list.length > 2 && <p className="text-xs text-stone-500 sm:hidden">Swipe sideways to see all {list.length}.</p>}
      <div className="-mx-4 overflow-x-auto px-4">
        <table className="w-full min-w-[32rem] text-sm" aria-label="Compare places">
          <thead>
            <tr>
              <th className="w-28" />
              {list.map((l) => (
                <th key={l.id} scope="col" className="px-2 pb-2 text-left align-bottom font-semibold [overflow-wrap:anywhere]">
                  {l.name}
                  <span className="block text-xs font-normal text-stone-500">{statusLabel(l.status)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className="border-t border-stone-200 dark:border-stone-800">
                <th scope="row" className="py-1.5 pr-2 text-left font-normal text-stone-500">
                  {r.label}
                </th>
                {r.cells.map((c, i) => (
                  <td key={i} className={`tnum px-2 py-1.5 ${r.best === i ? "font-semibold text-emerald-700 dark:text-emerald-400" : ""}`}>
                    {c}
                    {r.best === i && <span className="sr-only"> (best)</span>}
                  </td>
                ))}
              </tr>
            ))}
            <tr className="border-t border-stone-200 dark:border-stone-800">
              <th scope="row" className="py-1.5 pr-2 text-left align-top font-normal text-stone-500">
                Has
              </th>
              {list.map((l) => (
                <td key={l.id} className="px-2 py-1.5 align-top text-xs">
                  {yesNo(l).join(" · ")}
                </td>
              ))}
            </tr>
            <tr className="border-t border-stone-200 dark:border-stone-800">
              <th scope="row" className="py-1.5 pr-2 text-left align-top font-normal text-stone-500">
                Misses
              </th>
              {list.map((l) => {
                const m = checkNeeds(l, a.settings).misses;
                return (
                  <td key={l.id} className="px-2 py-1.5 align-top text-xs text-amber-800 dark:text-amber-300">
                    {m.length ? m.join(" · ") : <span className="text-emerald-700 dark:text-emerald-400">Nothing</span>}
                  </td>
                );
              })}
            </tr>
            {(["pro", "con"] as const).map((k) => (
              <tr key={k} className="border-t border-stone-200 dark:border-stone-800">
                <th scope="row" className="py-1.5 pr-2 text-left align-top font-normal text-stone-500">
                  {k === "pro" ? "👍 Pros" : "👎 Cons"}
                </th>
                {list.map((l) => {
                  const t = takesFor(a.takes, l.id, a.userId);
                  const items = k === "pro" ? t.pros : t.cons;
                  return (
                    <td key={l.id} className="px-2 py-1.5 align-top">
                      <ul className="list-disc space-y-0.5 pl-4 text-xs [overflow-wrap:anywhere]">
                        {items.map((x) => (
                          <li key={x.id}>{x.text}</li>
                        ))}
                      </ul>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-stone-500">Green is the best of these on that line. “Each month” is rent plus fees and pet rent.</p>
    </div>
  );
}
