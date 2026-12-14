"use client";
import { useCallback, useEffect, useState } from "react";
import { ScreenshotImportButton } from "@/components/calendar/ScreenshotImport";
import { supabaseBrowser } from "@/lib/supabase/client";

type Feed = { id: string; calendar: string; label: string | null; last_fetched_at: string | null; last_error: string | null; event_count: number | null };

export function CalendarsCard() {
  const supabase = supabaseBrowser();
  const [feeds, setFeeds] = useState<Feed[] | null>(null);
  const [adding, setAdding] = useState<"work" | "personal" | null>(null);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    // The link itself is never read back into the page.
    const { data, error } = await supabase.from("calendar_feeds").select("id, calendar, label, last_fetched_at, last_error, event_count").order("created_at");
    setFeeds(error ? [] : ((data as Feed[]) ?? []));
  }, [supabase]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const add = async () => {
    if (!adding || !url.trim()) return;
    setBusy(true);
    setMsg(null);
    const res = await fetch("/api/calendar/feeds", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url, calendar: adding }) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setMsg(j.error ?? "Couldn't add that calendar.");
    setMsg(`Added. Found ${j.events} event${j.events === 1 ? "" : "s"} in the next two weeks.`);
    setUrl("");
    setAdding(null);
    load();
  };

  const remove = async (id: string) => {
    await fetch("/api/calendar/feeds", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
    load();
  };

  return (
    <section className="card p-4" aria-label="Calendars">
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">Calendars</h2>
      <p className="mb-3 text-stone-600 dark:text-stone-400">Your events show as grey blocks on the Today timeline, and the brain dump plans around them. Read-only.</p>

      {feeds?.map((f) => (
        <div key={f.id} className="mb-2 flex items-center gap-3 rounded-xl bg-stone-50 p-3 dark:bg-stone-950">
          <span className="text-xl" aria-hidden>
            {f.calendar === "work" ? "💼" : "🗓️"}
          </span>
          <div className="min-w-0 flex-1">
            <div className="font-medium">{f.label ?? (f.calendar === "work" ? "Work" : "Personal")}</div>
            <div className={`text-xs ${f.last_error ? "text-red-600" : "text-stone-500"}`}>
              {f.last_error ? f.last_error : f.last_fetched_at ? `${f.event_count ?? 0} events · updated ${new Date(f.last_fetched_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : "Waiting…"}
            </div>
          </div>
          <button className="btn-ghost min-h-9 px-2 text-sm text-red-600" onClick={() => remove(f.id)}>
            Remove
          </button>
        </div>
      ))}

      {!adding && (
        <div className="grid grid-cols-2 gap-2">
          <button className="btn-outline" onClick={() => setAdding("work")}>
            + Work (Outlook)
          </button>
          <button className="btn-outline" onClick={() => setAdding("personal")}>
            + Personal (Google)
          </button>
        </div>
      )}

      {!adding && (
        <div className="mt-2">
          <ScreenshotImportButton className="btn-ghost w-full text-sm" label="📷 Work calendar from a screenshot" />
        </div>
      )}

      {adding && (
        <div className="space-y-3 rounded-xl bg-stone-50 p-3 text-sm dark:bg-stone-950">
          {adding === "work" ? (
            <ol className="list-decimal space-y-1 pl-5 text-stone-700 dark:text-stone-300">
              <li>On a computer, open Outlook on the web (outlook.office.com).</li>
              <li>
                ⚙ Settings → <strong>Calendar</strong> → <strong>Shared calendars</strong> → <strong>Publish a calendar</strong>.
              </li>
              <li>
                Pick <strong>Calendar</strong> and <strong>Can view all details</strong> (or titles only), then <strong>Publish</strong>.
              </li>
              <li>
                Copy the <strong>ICS</strong> link and paste it below.
              </li>
              <li className="text-stone-500">No Publish option? Your work account has it turned off. Use a screenshot instead (button below the calendars).</li>
            </ol>
          ) : (
            <ol className="list-decimal space-y-1 pl-5 text-stone-700 dark:text-stone-300">
              <li>On a computer, open calendar.google.com.</li>
              <li>
                ⚙ Settings → click your calendar on the left → <strong>Integrate calendar</strong>.
              </li>
              <li>
                Copy <strong>Secret address in iCal format</strong> and paste it below.
              </li>
              <li className="text-stone-500">iCloud works too: Calendar app → ⓘ next to a calendar → Public Calendar → Share Link.</li>
            </ol>
          )}
          <input
            className="input"
            placeholder="https://…ics"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            aria-label="Calendar link"
            autoCapitalize="off"
            autoCorrect="off"
          />
          <p className="text-xs text-stone-500">This link is private, like a password. It&apos;s stored only for your account and never shown again.</p>
          <div className="flex gap-2">
            <button className="btn-ghost flex-1" onClick={() => setAdding(null)}>
              Cancel
            </button>
            <button className="btn-primary flex-[2]" disabled={busy || !url.trim()} onClick={add}>
              {busy ? "Checking…" : "Add calendar"}
            </button>
          </div>
        </div>
      )}
      {msg && <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">{msg}</p>}
    </section>
  );
}
