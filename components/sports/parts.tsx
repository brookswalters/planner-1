"use client";
// Small shared pieces for the Sports page.
import { useRef, useState, type ReactNode } from "react";
import { prepare } from "@/components/calendar/ScreenshotImport";

export const H2 = ({ children }: { children: ReactNode }) => <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">{children}</h2>;
export const moneyOrNull = (s: string) => (s.trim() === "" || Number.isNaN(Number(s.replace(/[$,]/g, ""))) ? null : Math.round(Number(s.replace(/[$,]/g, "")) * 100) / 100);
export const intOrNull = (s: string) => (s.trim() === "" || Number.isNaN(Number(s)) ? null : Math.round(Number(s)));
export const usd = (v: number) => `${v < 0 ? "−" : ""}$${Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
export const plusMinus = (v: number) => (v > 0 ? `+${usd(v)}` : usd(v));
export const tone = (v: number) => (v > 0 ? "text-emerald-700 dark:text-emerald-400" : v < 0 ? "text-red-700 dark:text-red-400" : "text-stone-500");
/** datetime-local value (this device's time) ↔ ISO. */
export const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
export const fromLocalInput = (s: string) => (s ? new Date(s).toISOString() : null);
export const whenLabel = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { timeZone: "America/Chicago", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export function Err({ msg }: { msg: string | null }) {
  if (!msg) return null;
  return <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{msg}</p>;
}

/** "📷 …" button: pick screenshots, send them (and only them) to be read, hand back what came back. */
export function ShotButton<T>({ mode, label, onRead, className = "btn-outline" }: { mode: "fantasy" | "slips"; label: string; onRead: (out: T) => void; className?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const read = async (list: FileList | null) => {
    const files = [...(list ?? [])].slice(0, 6);
    if (!files.length) return;
    setBusy(true);
    setError(null);
    try {
      const payload = await Promise.all(files.map(prepare));
      const res = await fetch("/api/sports/screenshot", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode, files: payload }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? "Couldn't read that.");
      onRead(j as T);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't read that.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button type="button" className={className} onClick={() => ref.current?.click()} disabled={busy}>
        {busy ? "Reading…" : label}
      </button>
      <input
        ref={ref}
        type="file"
        accept="image/*"
        multiple={mode === "slips"}
        className="hidden"
        aria-label={`${label} file`}
        onChange={(e) => {
          void read(e.target.files);
          e.target.value = "";
        }}
      />
      {error && <p className="basis-full rounded-lg bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
    </>
  );
}

/** Money by month as bars: up is green, down is red, with the amount at the end. */
export function NetBars({ rows, label }: { rows: { month: string; net: number }[]; label: string }) {
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.net)));
  const mon = (ym: string) => new Date(ym + "-15T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", month: "short" });
  return (
    <ul className="space-y-1" aria-label={label}>
      {rows.map((r) => (
        <li key={r.month} className="grid grid-cols-[2.5rem_1fr_5.5rem] items-center gap-2 text-sm">
          <span className="text-stone-500">{mon(r.month)}</span>
          <span className="relative h-3 rounded-full bg-stone-100 dark:bg-stone-800">
            <span className={`absolute inset-y-0 left-0 rounded-full ${r.net >= 0 ? "bg-emerald-600" : "bg-red-600"}`} style={{ width: `${(Math.abs(r.net) / max) * 100}%` }} />
          </span>
          <span className={`tnum text-right ${tone(r.net)}`}>{plusMinus(r.net)}</span>
        </li>
      ))}
    </ul>
  );
}
