"use client";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { supabaseBrowser } from "@/lib/supabase/client";

export function Copy({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <code className="min-w-0 flex-1 truncate rounded-lg bg-stone-100 px-2 py-2 text-xs dark:bg-stone-800">{value}</code>
      <button
        className="btn-outline min-h-9 px-3 text-sm"
        aria-label={`Copy ${label}`}
        onClick={async () => {
          await navigator.clipboard?.writeText(value).catch(() => {});
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        }}
      >
        {done ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

export function SiriCard() {
  const { profile } = useData();
  const [state, setState] = useState<"loading" | "none" | "on">("loading");
  const [lastUsed, setLastUsed] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");
  const [busy, setBusy] = useState(false);
  const lists = profile?.home === "lists";
  const name = lists ? "Add to my list" : "Add to Life Hub";

  useEffect(() => {
    // Browser-only: the site's address for the Shortcut, and whether a token exists.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOrigin(window.location.origin);
    supabaseBrowser()
      .from("api_tokens")
      .select("last_used_at")
      .or('label.is.null,label.neq."Apple Fitness"')
      .limit(1)
      .then(({ data, error }) => {
        if (error) return setState("none");
        setState(data?.length ? "on" : "none");
        setLastUsed(data?.[0]?.last_used_at ?? null);
      });
  }, []);

  const make = async () => {
    setBusy(true);
    const res = await fetch("/api/capture/token", { method: "POST" });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok) {
      setToken(j.token);
      setState("on");
    }
  };
  const revoke = async () => {
    setBusy(true);
    await fetch("/api/capture/token", { method: "DELETE" });
    setBusy(false);
    setToken(null);
    setState("none");
  };

  return (
    <section className="card p-4" aria-label="Siri & Shortcuts">
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">Siri &amp; Shortcuts</h2>
      <p className="text-stone-600 dark:text-stone-400">
        Say <strong>“Hey Siri, {name}”</strong>, then say it:{" "}
        {lists ? <em>“eggs and milk to groceries”</em> : <em>“call the vet about Hank’s meds tomorrow”</em>}.{" "}
        {lists ? "It lands on the right list." : "It waits on Today for you to organize."}
      </p>

      {state === "none" && (
        <button className="btn-primary mt-3 w-full" disabled={busy} onClick={make}>
          Set up Siri quick-add
        </button>
      )}
      {state === "on" && !token && (
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="text-sm text-stone-500">Connected{lastUsed ? ` · last used ${new Date(lastUsed).toLocaleDateString()}` : ""}</span>
          <div className="flex gap-1">
            <button className="btn-ghost min-h-9 px-2 text-sm" disabled={busy} onClick={make}>
              New token
            </button>
            <button className="btn-ghost min-h-9 px-2 text-sm text-red-600" disabled={busy} onClick={revoke}>
              Turn off
            </button>
          </div>
        </div>
      )}

      {token && (
        <div className="mt-3 space-y-3 rounded-xl bg-stone-50 p-3 text-sm dark:bg-stone-950">
          <p className="font-medium">Your token (shown once; it works like a password, so keep it to yourself):</p>
          <Copy value={token} label="token" />
          <ol className="list-decimal space-y-2 pl-5 text-stone-700 dark:text-stone-300">
            <li>
              Open the <strong>Shortcuts</strong> app → <strong>+</strong>. Name it <strong>{name}</strong> (that&apos;s what you&apos;ll say to Siri).
            </li>
            <li>
              Add <strong>Ask for Input</strong> (Text). Prompt: <em>What should I add?</em>
            </li>
            <li>
              Add <strong>Get Contents of URL</strong> with this URL:
              <div className="mt-1">
                <Copy value={`${origin}/api/capture`} label="URL" />
              </div>
              Tap ▸ to expand: Method <strong>POST</strong>. Headers: add <strong>Authorization</strong> = <code>Bearer</code> + a space + your token.
              Request Body <strong>JSON</strong>: add a Text field named <strong>text</strong>, value = <strong>Provided Input</strong>.
            </li>
            <li>
              Add <strong>Show Result</strong> (Siri reads it back, like “Added Eggs to Groceries.”).
            </li>
            <li>
              Optional: in the shortcut&apos;s ⓘ settings turn on <strong>Show in Share Sheet</strong> to share text from any app.
            </li>
          </ol>
          <button className="btn-outline w-full" onClick={() => setToken(null)}>
            I&apos;ve saved it
          </button>
        </div>
      )}
    </section>
  );
}
