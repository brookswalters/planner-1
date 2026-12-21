"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { longish } from "@/lib/documents";
import { petEmoji } from "@/lib/hank";
import { telHref } from "@/lib/health";
import { EMPTY_INFO, SHEET_PARTS, cleanInfo, filledParts, latestWeight, sheetMeds, sheetShots, type SheetInfo, type SheetPart } from "@/lib/pet-sheet";
import { useHank } from "./useHank";

const hideKey = (uid: string, pet: string) => `lifehub:sheet-hide:${uid}:${pet}`;
const INFO_COLS = "microchip, vet_clinic, vet_phone, emergency_contact, feeding, sitter_notes";

/** A one-page sheet for whoever watches your pet: print it or save it as a PDF. Pick what goes on it. */
export function PetSheet() {
  const params = useSearchParams();
  const h = useHank({ full: true, petId: params.get("pet") });
  const [info, setInfo] = useState<SheetInfo | null>(null);
  const [ready, setReady] = useState(true);
  const [editing, setEditing] = useState(false);
  const [hidden, setHidden] = useState<Set<SheetPart>>(new Set());
  const pet = h.pet;
  const uid = h.userId;
  const supabase = h.supabase;

  const loadInfo = useCallback(async () => {
    if (!pet) return;
    const { data, error } = await supabase.from("pets").select(INFO_COLS).eq("id", pet.id).maybeSingle();
    if (error) {
      setReady(false);
      setInfo(EMPTY_INFO);
      return;
    }
    setReady(true);
    setInfo({ ...EMPTY_INFO, ...((data ?? {}) as Partial<SheetInfo>) });
  }, [supabase, pet]);
  useEffect(() => {
    const t = setTimeout(loadInfo, 0);
    return () => clearTimeout(t);
  }, [loadInfo]);
  useEffect(() => {
    if (!uid || !pet) return;
    const t = setTimeout(() => {
      try {
        setHidden(new Set(JSON.parse(localStorage.getItem(hideKey(uid, pet.id)) ?? "[]") as SheetPart[]));
      } catch {
        setHidden(new Set());
      }
    }, 0);
    return () => clearTimeout(t);
  }, [uid, pet]);

  if (!h.loaded || (pet && !info)) return <p className="mx-auto max-w-3xl text-stone-500">Loading…</p>;
  if (!pet || !info)
    return (
      <p className="mx-auto max-w-3xl">
        No pet yet. <Link href="/pets">Add one on Pets</Link>.
      </p>
    );

  const data = { info, items: h.items, meds: h.meds, shots: h.shots, weights: h.weights };
  const filled = filledParts(data);
  const show = (p: SheetPart) => filled.has(p) && !hidden.has(p);
  const toggle = (p: SheetPart) => {
    const next = new Set(hidden);
    if (next.has(p)) next.delete(p);
    else next.add(p);
    setHidden(next);
    if (uid) localStorage.setItem(hideKey(uid, pet.id), JSON.stringify([...next]));
  };
  const meds = sheetMeds(h.meds);
  const shots = sheetShots(h.shots);
  const w = latestWeight(h.weights);
  const tel = telHref(info.vet_phone);

  return (
    <div className="print-area mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Link href={`/pets?pet=${pet.id}`} className="btn-ghost -ml-2 px-2 text-sm">
          ← {pet.name}
        </Link>
        <span className="mr-auto" />
        {ready && (
          <button className="btn-outline" onClick={() => setEditing(!editing)} aria-expanded={editing}>
            {editing ? "Close" : "Edit sitter info"}
          </button>
        )}
        <button className="btn-primary" onClick={() => window.print()}>
          🖨️ Print or save as PDF
        </button>
      </div>
      {!ready && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 print:hidden dark:bg-amber-950 dark:text-amber-200">
          To add a microchip number, vet, emergency contact, feeding and notes, run <code>supabase/migrations/20270209000000_pet_sheet.sql</code> in Supabase.
        </p>
      )}
      {editing && (
        <InfoForm
          info={info}
          name={pet.name}
          onSave={async (next) => {
            const { error } = await supabase.from("pets").update(cleanInfo(next)).eq("id", pet.id);
            if (error) return error.message;
            await loadInfo();
            setEditing(false);
            return null;
          }}
        />
      )}
      <fieldset className="card p-4 print:hidden">
        <legend className="sr-only">What goes on the sheet</legend>
        <p className="mb-2 text-sm font-semibold">On the sheet</p>
        <div className="grid gap-1 sm:grid-cols-2">
          {SHEET_PARTS.map((p) => (
            <label key={p.id} className={`flex min-h-10 items-center gap-2 text-sm ${filled.has(p.id) ? "" : "text-stone-400"}`}>
              <input type="checkbox" className="h-5 w-5" checked={filled.has(p.id) && !hidden.has(p.id)} disabled={!filled.has(p.id)} onChange={() => toggle(p.id)} />
              {p.label}
              {!filled.has(p.id) && " (nothing yet)"}
            </label>
          ))}
        </div>
        <p className="mt-2 text-xs text-stone-500">Only what you print leaves the app. Nothing here is sent to Claude.</p>
      </fieldset>

      <article className="card space-y-4 p-5" aria-label="Sitter sheet">
        <header>
          <h1 className="text-2xl font-bold tracking-tight">
            {petEmoji(pet)} {pet.name}
          </h1>
          <p className="text-sm text-stone-500">Sitter sheet · updated {longish(h.today)}</p>
        </header>
        {show("contacts") && (
          <Part title="In an emergency">
            <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[auto_1fr]">
              {(info.vet_clinic || info.vet_phone) && (
                <Row label="Vet">
                  {info.vet_clinic}
                  {info.vet_clinic && info.vet_phone ? " · " : ""}
                  {info.vet_phone && (tel ? <a href={tel}>{info.vet_phone}</a> : info.vet_phone)}
                </Row>
              )}
              {info.emergency_contact && <Row label="Emergency contact">{info.emergency_contact}</Row>}
              {info.microchip && <Row label="Microchip">{info.microchip}</Row>}
            </dl>
          </Part>
        )}
        {show("feeding") && (
          <Part title="Feeding & daily routine">
            {info.feeding && <p className="whitespace-pre-wrap">{info.feeding}</p>}
            {h.items.length > 0 && (
              <ul className="mt-1 list-inside list-disc">
                {h.items.map((i) => (
                  <li key={i.id}>{i.label}</li>
                ))}
              </ul>
            )}
          </Part>
        )}
        {show("meds") && (
          <Part title="Meds">
            <ul className="space-y-1">
              {meds.map((m) => (
                <li key={m.name}>
                  <span className="font-medium">{m.name}</span> · {m.how}
                  {m.next ? ` · next ${longish(m.next)}` : ""}
                </li>
              ))}
            </ul>
          </Part>
        )}
        {show("vaccines") && (
          <Part title="Vaccines">
            <ul className="space-y-1">
              {shots.map((s) => (
                <li key={s.name}>
                  <span className="font-medium">{s.name}</span>
                  {s.last ? ` · last ${longish(s.last)}` : ""}
                  {s.next ? ` · next due ${longish(s.next)}` : ""}
                </li>
              ))}
            </ul>
          </Part>
        )}
        {show("weight") && w && (
          <Part title="Weight">
            <p>
              {w.lbs} lb ({longish(w.day)})
            </p>
          </Part>
        )}
        {show("notes") && (
          <Part title="Notes & quirks">
            <p className="whitespace-pre-wrap">{info.sitter_notes}</p>
          </Part>
        )}
        {filled.size === 0 && <p className="text-stone-500 print:hidden">Nothing to show yet. Tap Edit sitter info to add the vet, an emergency contact and how to feed {pet.name}.</p>}
      </article>
    </div>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="break-inside-avoid" aria-label={title}>
      <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-stone-500">{title}</h2>
      {children}
    </section>
  );
}
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-stone-500">{label}</dt>
      <dd>{children}</dd>
    </>
  );
}

function InfoForm({ info, name, onSave }: { info: SheetInfo; name: string; onSave: (i: SheetInfo) => Promise<string | null> }) {
  const [v, setV] = useState<SheetInfo>(info);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const field = (k: keyof SheetInfo) => ({ value: v[k] ?? "", onChange: (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value }) });
  return (
    <form
      className="card space-y-3 p-4 print:hidden"
      aria-label="Sitter info"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setErr(await onSave(v));
        setBusy(false);
      }}
    >
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-sm">
          <span className="mb-1 block text-stone-500">Vet clinic</span>
          <input className="input w-full" maxLength={120} {...field("vet_clinic")} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-stone-500">Vet phone</span>
          <input className="input w-full" type="tel" maxLength={40} {...field("vet_phone")} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-stone-500">Emergency contact</span>
          <input className="input w-full" maxLength={200} placeholder="Name and phone" {...field("emergency_contact")} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-stone-500">Microchip number</span>
          <input className="input w-full" maxLength={60} {...field("microchip")} />
        </label>
      </div>
      <label className="block text-sm">
        <span className="mb-1 block text-stone-500">Feeding</span>
        <textarea className="input min-h-16 w-full" maxLength={1000} placeholder="What, how much and when" {...field("feeding")} />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-stone-500">Notes & quirks</span>
        <textarea className="input min-h-20 w-full" maxLength={2000} placeholder={`Walks, hiding spots, what scares ${name}, foods to avoid, house rules`} {...field("sitter_notes")} />
      </label>
      {err && <p className="text-sm text-red-600">{err}</p>}
      <button className="btn-primary w-full" disabled={busy}>
        {busy ? "Saving…" : "Save"}
      </button>
    </form>
  );
}
