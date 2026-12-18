"use client";
import { useRef, useState } from "react";
import { prepare } from "@/components/calendar/ScreenshotImport";
import { WORKOUT_KINDS, workoutKindOf, type WorkoutKind } from "@/lib/gym";
import type { GymShotItem } from "@/lib/gym-shot";
import { prettyDate } from "@/lib/time";
import type { GymApi } from "./useGym";

type Item = GymShotItem & { keep: boolean };
const clock = (hhmm: string) => {
  const h = +hhmm.slice(0, 2);
  return `${h % 12 || 12}:${hhmm.slice(3)} ${h < 12 ? "AM" : "PM"}`;
};

/**
 * Gym visits, classes and sauna sessions from a screenshot of the club's app (Sports Core or any other).
 * Only the picked screenshot goes to Claude; the person checks the list before anything is saved.
 */
export function GymShotImport({ g, onError }: { g: GymApi; onError: (e: string | null) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<"idle" | "reading" | "review" | "saving">("idle");
  const [items, setItems] = useState<Item[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [how, setHow] = useState(false);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    onError(null);
    setMsg(null);
    setStage("reading");
    try {
      const img = await prepare(f);
      const res = await fetch("/api/gym/screenshot", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ image: img.data, mediaType: img.mediaType }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? "Couldn't read that screenshot.");
      if (!j.items?.length) throw new Error("Didn't find any visits or classes in that picture. Try the app's history or bookings screen.");
      setItems((j.items as GymShotItem[]).map((i) => ({ ...i, keep: true })));
      setStage("review");
    } catch (e) {
      onError(e instanceof Error ? e.message : "Something went wrong.");
      setStage("idle");
    }
    if (fileRef.current) fileRef.current.value = "";
  };

  const save = async () => {
    setStage("saving");
    const res = await fetch("/api/gym/screenshot", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ items: items.filter((i) => i.keep).map((i) => ({ date: i.date, time: i.time, title: i.title, kind: i.kind, minutes: i.minutes, place: i.place, booked: i.booked })) }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      onError(j.error ?? "Couldn't save.");
      setStage("review");
      return;
    }
    const parts = [
      j.added ? `Added ${j.added} visit${j.added === 1 ? "" : "s"}` : "",
      j.skipped ? `${j.skipped} already here` : "",
      j.planned ? `${j.planned} booking${j.planned === 1 ? "" : "s"} put on their days` : "",
    ].filter(Boolean);
    setMsg(parts.length ? parts.join(" · ") + "." : "Nothing new.");
    setItems([]);
    setStage("idle");
    await g.sync();
  };

  const patch = (i: number, p: Partial<Item>) => setItems((l) => l.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const kept = items.filter((i) => i.keep).length;

  return (
    <section className="card min-w-0 space-y-2 p-4 md:col-span-2" aria-label="Gym app screenshot">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <h2 className="whitespace-nowrap text-sm font-semibold uppercase tracking-wide text-stone-500">📷 From your gym&apos;s app</h2>
        <button className="btn-ghost -mr-2 min-h-11 px-3 text-sm" onClick={() => setHow(!how)}>
          {how ? "Hide how" : "How"}
        </button>
      </div>
      <p className="text-sm text-stone-600 dark:text-stone-400">
        Screenshot your visit history, classes or bookings in Sports Core (or any gym app) and pick it here. Past visits are logged; upcoming bookings go on Today on their day.
      </p>
      {how && (
        <ol className="list-decimal space-y-1 rounded-xl bg-stone-50 p-3 pl-8 text-sm text-stone-700 dark:bg-stone-950 dark:text-stone-300">
          <li>In the app, open your check-in or visit history, your class schedule, or My Bookings.</li>
          <li>Take a screenshot where dates and names are readable. Several screens? One at a time; the same visit twice is only added once.</li>
          <li>Pick it below. Claude reads only that picture, and you check the list before anything is saved.</li>
        </ol>
      )}
      {msg && (
        <p role="status" className="text-sm text-green-700 dark:text-green-400">
          {msg}
        </p>
      )}
      <input ref={fileRef} type="file" accept="image/*" className="hidden" aria-label="Gym app screenshot file" onChange={(e) => onFile(e.target.files?.[0])} />
      {(stage === "idle" || stage === "reading") && (
        <button className="btn-outline w-full" disabled={stage === "reading"} onClick={() => fileRef.current?.click()}>
          {stage === "reading" ? "Reading…" : "Pick a screenshot"}
        </button>
      )}
      {(stage === "review" || stage === "saving") && (
        <div className="space-y-2">
          <ul className="divide-y divide-stone-100 dark:divide-stone-800">
            {items.map((it, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2 py-2">
                <input type="checkbox" className="h-5 w-5" checked={it.keep} onChange={(e) => patch(i, { keep: e.target.checked })} aria-label={`Keep ${it.title} on ${it.date}`} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">
                    {workoutKindOf(it.kind).emoji} {it.title}
                  </span>
                  <span className="block truncate text-sm text-stone-500">
                    {prettyDate(it.date, g.today)}
                    {it.time ? ` · ${clock(it.time)}` : ""}
                    {it.minutes ? ` · ${it.minutes} min` : ""}
                    {it.place ? ` · ${it.place}` : ""}
                    {it.booked ? " · booked" : ""}
                  </span>
                </span>
                <select className="input ml-7 basis-full py-1 text-sm sm:ml-0 sm:w-auto sm:basis-auto" value={it.kind} onChange={(e) => patch(i, { kind: e.target.value as WorkoutKind })} aria-label={`Type for ${it.title}`}>
                  {WORKOUT_KINDS.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.emoji} {k.label}
                    </option>
                  ))}
                </select>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <button className="btn-primary flex-1" disabled={!kept || stage === "saving"} onClick={save}>
              {stage === "saving" ? "Saving…" : `Add ${kept}`}
            </button>
            <button className="btn-ghost px-4" disabled={stage === "saving"} onClick={() => (setItems([]), setStage("idle"))}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
