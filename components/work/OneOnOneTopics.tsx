"use client";
import { useCallback, useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { supabaseBrowser } from "@/lib/supabase/client";
import { openNotion, useNotionHub } from "./notionHub";

type Topic = { id: string; text: string };

/** "Talk about at my 1 on 1": jot topics any time; one tap puts them on a new 1 on 1 page in Notion. */
export function OneOnOneTopics({ onSent }: { onSent: () => void }) {
  const { userId } = useData();
  const hub = useNotionHub();
  const [topics, setTopics] = useState<Topic[] | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; url?: string } | null>(null);
  const load = useCallback(async () => {
    const { data } = await supabaseBrowser().from("one_on_one_topics").select("id, text").is("sent_at", null).order("created_at");
    setTopics((data ?? []) as Topic[]);
  }, []);
  useEffect(() => {
    const t = setTimeout(load, 0);
    window.addEventListener("lifehub:one-on-one", load);
    return () => {
      clearTimeout(t);
      window.removeEventListener("lifehub:one-on-one", load);
    };
  }, [load]);
  const add = async () => {
    const t = text.trim();
    if (!t || !userId) return;
    setText("");
    await supabaseBrowser().from("one_on_one_topics").insert({ user_id: userId, text: t.slice(0, 300) });
    await load();
  };
  return (
    <div className="space-y-2 border-t border-stone-100 pt-3 dark:border-stone-800" aria-label="1 on 1 topics">
      <div className="text-sm font-medium">To talk about</div>
      {topics && topics.length > 0 && (
        <ul className="text-sm">
          {topics.map((t) => (
            <li key={t.id} className="flex min-h-10 items-center gap-2">
              <span className="min-w-0 flex-1">· {t.text}</span>
              <button
                className="btn-ghost min-h-10 px-2 text-stone-500"
                aria-label={`Remove ${t.text}`}
                onClick={async () => {
                  setTopics((l) => l?.filter((x) => x.id !== t.id) ?? null);
                  await supabaseBrowser().from("one_on_one_topics").delete().eq("id", t.id);
                }}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <input className="input" placeholder="Something to bring up" value={text} onChange={(e) => setText(e.target.value)} aria-label="1 on 1 topic" />
        <button className="btn-outline shrink-0" disabled={!text.trim()}>
          Add
        </button>
      </form>
      {hub?.oneonone_ds ? (
        <button
          className="btn-primary w-full"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const j = await openNotion({ action: "one-on-one" });
            setBusy(false);
            if (j.error) return setMsg({ ok: false, text: j.error });
            setMsg({ ok: true, text: `Made your 1 on 1 page${j.topics ? ` with ${j.topics} topic${j.topics === 1 ? "" : "s"}` : ""} and your wins since last time.`, url: j.url });
            await load();
            onSent();
          }}
        >
          {busy ? "Making the page…" : "📝 Start 1 on 1 page in Notion"}
        </button>
      ) : hub ? (
        <p className="text-xs text-stone-500">Pick your 1 on 1 database in Settings → Notion and these go onto a new 1 on 1 page with one tap.</p>
      ) : null}
      {msg && (
        <p className={`text-sm ${msg.ok ? "text-green-700 dark:text-green-400" : "text-red-600"}`}>
          {msg.text}{" "}
          {msg.url && (
            <a className="underline" href={msg.url} target="_blank" rel="noreferrer">
              Open ↗
            </a>
          )}
        </p>
      )}
    </div>
  );
}
