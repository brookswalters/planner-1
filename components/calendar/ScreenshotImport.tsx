"use client";
import { useRef, useState } from "react";
import { Sheet } from "@/components/Sheet";
import { REPEATS, type Repeats, repeatLabel } from "@/lib/event-series";
import { prettyDate, todayCT } from "@/lib/time";

type Ev = { title: string; date: string; start: string | null; end: string | null; all_day: boolean; repeats: Repeats };

/** Shrink to at most 2000px on the long side, as JPEG, so uploads stay small and fast. */
export async function prepare(file: File): Promise<{ data: string; mediaType: "image/jpeg" }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error("That file isn't an image."));
      i.src = url;
    });
    const scale = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    return { data: c.toDataURL("image/jpeg", 0.85).split(",")[1], mediaType: "image/jpeg" };
  } finally {
    URL.revokeObjectURL(url);
  }
}


type Cal = "work" | "apple";

export function ScreenshotImportButton({
  className = "btn-outline",
  label = "📷 From a screenshot",
  calendar = "work",
}: {
  className?: string;
  label?: string;
  /** work: Outlook meetings on the work calendar. apple: Apple Calendar events on the personal calendar. */
  calendar?: Cal;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className={className} onClick={() => setOpen(true)}>
        {label}
      </button>
      {open && <ScreenshotSheet calendar={calendar} onClose={() => setOpen(false)} />}
    </>
  );
}

function ScreenshotSheet({ calendar, onClose }: { calendar: Cal; onClose: () => void }) {
  const apple = calendar === "apple";
  const fileRef = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<"pick" | "reading" | "review" | "saving" | "done">("pick");
  const [events, setEvents] = useState<Ev[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const today = todayCT();

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setErr(null);
    setStage("reading");
    try {
      const img = await prepare(f);
      const res = await fetch("/api/calendar/screenshot", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ image: img.data, mediaType: img.mediaType }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? "Couldn't read that screenshot.");
      if (!j.events?.length) throw new Error("Didn't find any events in that picture. Try the day or week view, zoomed so titles are readable.");
      setEvents((j.events as Ev[]).map((e) => ({ ...e, repeats: e.repeats ?? "none" })));
      setStage("review");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Something went wrong.");
      setStage("pick");
    }
  };

  const save = async () => {
    setStage("saving");
    const res = await fetch("/api/calendar/screenshot", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ events, calendar: apple ? "personal" : "work" }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      setErr(j.error ?? "Couldn't save.");
      setStage("review");
      return;
    }
    const parts = [`Saved ${j.saved} event${j.saved === 1 ? "" : "s"} on ${j.days} day${j.days === 1 ? "" : "s"}.`];
    if (j.repeating) parts.push(`${j.repeating} repeating meeting${j.repeating === 1 ? "" : "s"} added for the coming weeks.`);
    if (j.alreadyRepeating) parts.push(`${j.alreadyRepeating} ${j.alreadyRepeating === 1 ? "was" : "were"} already repeating.`);
    parts.push("They're on your timeline now.");
    setResult(parts.join(" "));
    setStage("done");
  };

  const patch = (i: number, p: Partial<Ev>) => setEvents((l) => l.map((e, j) => (j === i ? { ...e, ...p } : e)));
  const days = [...new Set(events.map((e) => e.date))];

  return (
    <Sheet open onClose={onClose} title={apple ? "Apple Calendar from a screenshot" : "Work calendar from a screenshot"} wide>
      {(stage === "pick" || stage === "reading") && (
        <div className="space-y-3">
          <ol className="list-decimal space-y-1 pl-5 text-sm text-stone-700 dark:text-stone-300">
            {apple ? (
              <>
                <li>
                  Open the Calendar app in <strong>Day</strong> view, or tap the list button (☰) to see days as a list. On iPad or Mac,{" "}
                  <strong>Week</strong> works too. Month view on iPhone only shows dots, so it won&apos;t work.
                </li>
                <li>Take a screenshot where the event names and times are readable. Several days? Do one screenshot at a time.</li>
                <li>Pick it below. Claude reads the events; you check them before anything is saved.</li>
              </>
            ) : (
              <>
                <li>
                  Open Outlook (phone, Teams or computer) in <strong>Day</strong> or <strong>Work week</strong> view.
                </li>
                <li>Take a screenshot where the meeting titles are readable.</li>
                <li>Pick it below. Claude reads the meetings; you check them before anything is saved.</li>
              </>
            )}
          </ol>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = ""; // so picking the same picture again still works
              onFile(f);
            }} aria-label="Calendar screenshot" />
          <button className="btn-primary w-full" disabled={stage === "reading"} onClick={() => fileRef.current?.click()}>
            {stage === "reading" ? "Reading your calendar…" : "Choose screenshot"}
          </button>
          <p className="text-xs text-stone-400">
            The picture is sent to Claude only to read it, and isn&apos;t stored. Uploading the same days again replaces what was there
            {apple ? " (only events from Apple Calendar screenshots)" : ""}.
          </p>
          {err && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{err}</p>}
        </div>
      )}

      {(stage === "review" || stage === "saving") && (
        <div>
          <p className="mb-2 text-sm text-stone-500">
            Check these. Fix a title or time, or remove anything that&apos;s wrong. Set <strong>Repeats</strong> on a recurring meeting and it fills
            in the coming weeks too.
          </p>
          <div className="max-h-[55dvh] space-y-3 overflow-y-auto">
            {days.map((d) => (
              <div key={d}>
                <div className="mb-1 text-sm font-semibold">{prettyDate(d, today)}</div>
                <ul className="space-y-1">
                  {events.map((e, i) =>
                    e.date !== d ? null : (
                      <li key={i} className="flex flex-wrap items-center gap-2 rounded-xl bg-stone-50 p-2 dark:bg-stone-950">
                        <input className="input min-h-10 min-w-0 flex-1 basis-full py-1 sm:basis-0" value={e.title} onChange={(x) => patch(i, { title: x.target.value })} aria-label="Event title" />
                        {e.all_day ? (
                          <span className="shrink-0 text-xs text-stone-500">All day</span>
                        ) : (
                          <span className="flex shrink-0 items-center gap-1">
                            <input type="time" className="input tnum min-h-10 w-[7.75rem] px-2 py-1 text-sm" value={e.start ?? ""} onChange={(x) => patch(i, { start: x.target.value })} aria-label={`Start of ${e.title}`} />
                            <span className="text-stone-400">–</span>
                            <input type="time" className="input tnum min-h-10 w-[7.75rem] px-2 py-1 text-sm" value={e.end ?? ""} onChange={(x) => patch(i, { end: x.target.value })} aria-label={`End of ${e.title}`} />
                          </span>
                        )}
                        <button className="btn-ghost min-h-10 px-2 text-stone-400" onClick={() => setEvents((l) => l.filter((_, j) => j !== i))} aria-label={`Remove ${e.title}`}>
                          ✕
                        </button>
                        <label className="flex basis-full items-center gap-2 text-sm text-stone-500">
                          <span aria-hidden>↻</span>
                          <select
                            className={`input min-h-10 flex-1 py-1 text-sm ${e.repeats !== "none" ? "font-medium text-stone-900 dark:text-stone-100" : ""}`}
                            value={e.repeats}
                            onChange={(x) => patch(i, { repeats: x.target.value as Repeats })}
                            aria-label={`Repeats: ${e.title}`}
                          >
                            {REPEATS.map((r) => (
                              <option key={r} value={r}>
                                {repeatLabel(r, e.date)}
                              </option>
                            ))}
                          </select>
                        </label>
                      </li>
                    ),
                  )}
                </ul>
              </div>
            ))}
          </div>
          {err && <p className="mt-2 text-sm text-red-600">{err}</p>}
          <div className="mt-3 flex gap-2">
            <button className="btn-ghost flex-1" onClick={() => setStage("pick")}>
              Different picture
            </button>
            <button className="btn-primary flex-[2]" disabled={!events.length || stage === "saving"} onClick={save}>
              {stage === "saving" ? "Saving…" : `Save ${events.length} event${events.length === 1 ? "" : "s"}`}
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


