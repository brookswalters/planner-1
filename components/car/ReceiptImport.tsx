"use client";
import { useRef, useState } from "react";
import { Sheet } from "@/components/Sheet";
import { prepare } from "@/components/calendar/ScreenshotImport";
import type { Car } from "@/lib/car";
import { matchItem, sumLines, type LineKind, type Receipt } from "@/lib/car-receipt";
import { prettyDate } from "@/lib/time";
import type { CarApi } from "./useCar";

type Row = { title: string; cost: string; target: string }; // target: item:<id> | inspection | kind:<kind>
const KIND_OPTS: { v: LineKind; label: string }[] = [
  { v: "repair", label: "🛠️ Repair" },
  { v: "service", label: "🔧 Other service" },
  { v: "parts", label: "🔩 Parts" },
  { v: "fee", label: "🧾 Tax & fees" },
  { v: "other", label: "🚗 Other" },
];
const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const money = (s: string) => (s.trim() === "" || Number.isNaN(Number(s.replace(/[$,]/g, ""))) ? null : Math.round(Number(s.replace(/[$,]/g, "")) * 100) / 100);

async function readFile(f: File): Promise<{ file: string; mediaType: string }> {
  if (f.type === "application/pdf") {
    if (f.size > 4_000_000) throw new Error("That PDF is too big. Take a photo of the receipt instead.");
    const url = await new Promise<string>((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result as string);
      r.onerror = () => rej(new Error("Couldn't open that file."));
      r.readAsDataURL(f);
    });
    return { file: url.split(",")[1], mediaType: "application/pdf" };
  }
  const img = await prepare(f);
  return { file: img.data, mediaType: img.mediaType };
}

/** "🧾 Add a shop receipt": photo, screenshot or PDF of the invoice → checked → logged on this car. */
export function ReceiptImportButton({ c, car }: { c: CarApi; car: Car }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn-outline mt-2 w-full" onClick={() => setOpen(true)}>
        🧾 Add a shop receipt
      </button>
      {open && <ReceiptSheet c={c} car={car} onClose={() => setOpen(false)} />}
    </>
  );
}

function ReceiptSheet({ c, car, onClose }: { c: CarApi; car: Car; onClose: () => void }) {
  const items = c.items.filter((i) => i.car_id === car.id);
  const fileRef = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<"pick" | "reading" | "review" | "saving" | "done">("pick");
  const [err, setErr] = useState<string | null>(null);
  const [dupe, setDupe] = useState(false);
  const [date, setDate] = useState(c.today);
  const [shop, setShop] = useState("");
  const [miles, setMiles] = useState("");
  const [total, setTotal] = useState<number | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [result, setResult] = useState<string | null>(null);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setErr(null);
    setStage("reading");
    try {
      const body = await readFile(f);
      const res = await fetch("/api/car/receipt", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? "Couldn't read that receipt.");
      const r = j.receipt as Receipt;
      if (!r?.lines?.length) throw new Error("Didn't find any work or prices on that. Try a straighter, closer photo of the whole receipt.");
      setDate(r.date);
      setShop(r.shop ?? "");
      setMiles(r.miles != null ? String(r.miles) : "");
      setTotal(r.total);
      setRows(
        r.lines.map((l) => {
          const id = matchItem(l.job, items);
          return { title: l.description, cost: l.cost != null ? l.cost.toFixed(2) : "", target: id ? `item:${id}` : l.job === "inspection" ? "inspection" : `kind:${l.kind}` };
        }),
      );
      setStage("review");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Something went wrong.");
      setStage("pick");
    }
  };

  const save = async (again = false) => {
    setStage("saving");
    setErr(null);
    const lines = rows
      .filter((r) => r.title.trim())
      .map((r) => ({
        title: r.title.trim(),
        cost: money(r.cost),
        target: r.target.startsWith("item:") ? r.target.slice(5) : r.target === "inspection" ? "inspection" : null,
        kind: (r.target.startsWith("kind:") ? r.target.slice(5) : "service") as LineKind,
      }));
    const m = miles.trim() === "" ? null : Math.round(Number(miles.replace(/,/g, "")));
    const res = await fetch("/api/car/receipt", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ car_id: car.id, date, shop: shop.trim() || null, miles: Number.isFinite(m) ? m : null, lines, again }),
    });
    const j = await res.json().catch(() => ({}));
    if (res.status === 409 && j.duplicate) {
      setDupe(true);
      setStage("review");
      return;
    }
    if (!res.ok) {
      setErr(j.error ?? "Couldn't save.");
      setStage("review");
      return;
    }
    const parts = [`Logged ${usd(j.total)}${shop.trim() ? ` from ${shop.trim()}` : ""}.`];
    if (j.reset?.length) parts.push(`Reset: ${j.reset.join(", ")}.`);
    if (j.inspection) parts.push("Inspection moved a year out.");
    setResult(parts.join(" "));
    setStage("done");
    void c.sync();
  };

  const patch = (i: number, p: Partial<Row>) => setRows((l) => l.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const added = sumLines(rows.map((r) => ({ cost: money(r.cost) })));

  return (
    <Sheet open onClose={onClose} title="Shop receipt" wide>
      {(stage === "pick" || stage === "reading") && (
        <div className="space-y-3">
          <p className="text-sm text-stone-700 dark:text-stone-300">
            Take a photo of the invoice from the shop (or pick the PDF they emailed). Claude reads the work, prices and mileage; you check it before
            anything is saved.
          </p>
          <input
            ref={fileRef}
            type="file"
            accept="image/*,application/pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              onFile(f);
            }}
            aria-label="Receipt photo or PDF"
          />
          <button className="btn-primary w-full" disabled={stage === "reading"} onClick={() => fileRef.current?.click()}>
            {stage === "reading" ? "Reading the receipt…" : "📷 Take a photo or choose a file"}
          </button>
          <p className="text-xs text-stone-400">Only the receipt is sent to Claude, just to read it, and it isn&apos;t stored. Nothing else about your car goes with it.</p>
          {err && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{err}</p>}
        </div>
      )}

      {(stage === "review" || stage === "saving") && (
        <div>
          <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            <label className="text-sm">
              <span className="mb-1 block text-stone-500">Date</span>
              <input type="date" className="input w-full" max={c.today} value={date} onChange={(e) => setDate(e.target.value || c.today)} />
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-stone-500">Odometer</span>
              <input className="input tnum w-full" inputMode="numeric" placeholder="miles" value={miles} onChange={(e) => setMiles(e.target.value)} />
            </label>
            <label className="col-span-2 text-sm sm:col-span-1">
              <span className="mb-1 block text-stone-500">Shop</span>
              <input className="input w-full" value={shop} onChange={(e) => setShop(e.target.value)} placeholder="Shop name" />
            </label>
          </div>
          <div className="max-h-[50dvh] space-y-2 overflow-y-auto">
            {rows.map((r, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2 rounded-xl bg-stone-50 p-2 dark:bg-stone-950">
                <input className="input min-h-10 min-w-0 flex-1 py-1" value={r.title} onChange={(e) => patch(i, { title: e.target.value })} aria-label="What was done" />
                <input className="input tnum min-h-10 w-24 py-1 text-right" inputMode="decimal" placeholder="$" value={r.cost} onChange={(e) => patch(i, { cost: e.target.value })} aria-label={`Cost of ${r.title}`} />
                <button className="btn-ghost min-h-10 px-2 text-stone-400" onClick={() => setRows((l) => l.filter((_, j) => j !== i))} aria-label={`Remove ${r.title}`}>
                  ✕
                </button>
                <select
                  className={`input min-h-10 basis-full py-1 text-sm ${r.target.startsWith("item:") || r.target === "inspection" ? "font-medium" : ""}`}
                  value={r.target}
                  onChange={(e) => patch(i, { target: e.target.value })}
                  aria-label={`Counts as: ${r.title}`}
                >
                  {items.length > 0 && (
                    <optgroup label="Resets maintenance">
                      {items.map((it) => (
                        <option key={it.id} value={`item:${it.id}`}>
                          ✅ {it.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <option value="inspection">📋 Inspection (next one in a year)</option>
                  <optgroup label="Just log it">
                    {KIND_OPTS.map((k) => (
                      <option key={k.v} value={`kind:${k.v}`}>
                        {k.label}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>
            ))}
          </div>
          <button className="btn-ghost mt-1 text-sm" onClick={() => setRows((l) => [...l, { title: "", cost: "", target: "kind:repair" }])}>
            + Add a line
          </button>
          <p className="tnum mt-1 text-sm text-stone-500">
            Adds up to <strong className="text-stone-800 dark:text-stone-200">{usd(added)}</strong>
            {total != null && Math.abs(total - added) >= 0.01 && <span className="text-amber-700 dark:text-amber-400"> · receipt total says {usd(total)}</span>}
            {" · "}
            {prettyDate(date, c.today)}
          </p>
          {dupe && (
            <div className="mt-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
              This receipt looks already logged (same day and shop).{" "}
              <button className="font-medium underline" onClick={() => save(true)}>
                Log it again anyway
              </button>
            </div>
          )}
          {err && <p className="mt-2 text-sm text-red-600">{err}</p>}
          <div className="mt-3 flex gap-2">
            <button className="btn-ghost flex-1" onClick={() => setStage("pick")}>
              Different photo
            </button>
            <button className="btn-primary flex-[2]" disabled={!rows.some((r) => r.title.trim()) || stage === "saving"} onClick={() => save()}>
              {stage === "saving" ? "Saving…" : `Log ${usd(added)}`}
            </button>
          </div>
        </div>
      )}

      {stage === "done" && (
        <div className="py-4 text-center">
          <p className="text-lg">{result}</p>
          <button className="btn-primary mt-4 w-full" onClick={onClose}>
            Done
          </button>
        </div>
      )}
    </Sheet>
  );
}
