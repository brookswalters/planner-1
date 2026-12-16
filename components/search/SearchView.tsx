"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useData } from "@/components/DataProvider";
import { SOURCES, cleanQuery, matchedText, orFilter, type Row, type Source } from "@/lib/search";
import { supabaseBrowser } from "@/lib/supabase/client";
import { prettyDate } from "@/lib/time";

type Hit = { src: Source; row: Row };

/** Bold the query inside a line of text. */
function Mark({ text, q }: { text: string; q: string }): ReactNode {
  const i = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (i < 0) return text;
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded bg-amber-200/70 px-0.5 text-inherit dark:bg-amber-700/60">{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}

/** Search across everything you can see in the app. Runs as you, in your browser; nothing goes to Claude. */
export function SearchView() {
  const supabase = supabaseBrowser();
  const { today } = useData();
  const router = useRouter();
  const params = useSearchParams();
  const [text, setText] = useState(params.get("q") ?? "");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);
  const q = cleanQuery(text);

  useEffect(() => {
    const n = ++seq.current;
    const t = setTimeout(async () => {
      if (q.length < 2) {
        setHits(null);
        setBusy(false);
        return;
      }
      setBusy(true);
      const results = await Promise.all(
        SOURCES.map(async (src) => {
          let query = supabase
            .from(src.table)
            .select(["id", ...src.cols, ...(src.extra ?? [])].join(","))
            .or(orFilter(src.cols, q))
            .limit(8);
          if (src.order) query = query.order(src.order, { ascending: false, nullsFirst: false });
          const { data, error } = await query;
          // A screen that isn't set up yet (its table missing) just has no results.
          return error ? [] : ((data ?? []) as unknown as Row[]).map((row) => ({ src, row }));
        }),
      );
      if (n !== seq.current) return;
      setHits(results.flat());
      setBusy(false);
      // Keep the query in the address so Back returns to these results.
      router.replace(`/search?q=${encodeURIComponent(q)}`, { scroll: false });
    }, 250);
    return () => clearTimeout(t);
  }, [q, supabase, router]);

  const groups = new Map<string, Hit[]>();
  for (const h of hits ?? []) groups.set(h.src.group, [...(groups.get(h.src.group) ?? []), h]);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Search</h1>
      <form role="search" onSubmit={(e) => e.preventDefault()}>
        <input
          type="search"
          className="input text-lg"
          placeholder="Tasks, lists, people, recipes, workouts…"
          aria-label="Search everything"
          value={text}
          onChange={(e) => setText(e.target.value)}
          autoFocus
          enterKeyHint="search"
          autoComplete="off"
        />
      </form>
      {q.length < 2 ? (
        <p className="text-sm text-stone-500">
          Type at least two letters. Searches your tasks, lists, people, journal, memories, meals, trips, goals, home, pets, health, gym, car, money and work.
          Only you see your results.
          <span className="max-md:hidden"> Tip: press ⌘K or / from anywhere.</span>
        </p>
      ) : busy && !hits ? (
        <p className="text-sm text-stone-500">Searching…</p>
      ) : hits && hits.length === 0 ? (
        <p className="text-sm text-stone-500">Nothing matches “{q}”.</p>
      ) : (
        <div className="space-y-4" aria-live="polite">
          <p className="text-sm text-stone-500">
            {hits?.length} result{hits?.length === 1 ? "" : "s"}
            {busy ? " · updating…" : ""}
          </p>
          {[...groups].map(([group, list]) => (
            <section key={group} className="card p-2" aria-label={group}>
              <h2 className="px-2 pt-1 text-sm font-semibold uppercase tracking-wide text-stone-500">{group}</h2>
              <ul>
                {list.map(({ src, row }) => {
                  const title = src.title(row) || "(untitled)";
                  // Dates read like the rest of the app ("Tomorrow", "Sat, May 30").
                  const sub = src.sub?.(row, today)?.replace(/\b\d{4}-\d{2}-\d{2}\b/, (d) => prettyDate(d, today));
                  const more = matchedText(src, row, q);
                  return (
                    <li key={`${src.id}-${String(row.id)}`}>
                      <Link href={src.href(row, today)} className="flex min-h-12 items-start gap-3 rounded-lg px-2 py-2 hover:bg-stone-100 dark:hover:bg-stone-800">
                        <span aria-hidden className="pt-0.5">
                          {src.emoji}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">
                            <Mark text={title} q={q} />
                          </span>
                          {(sub || more) && (
                            <span className="block truncate text-sm text-stone-500">
                              {more ? <Mark text={more} q={q} /> : null}
                              {more && sub ? " · " : ""}
                              {sub}
                            </span>
                          )}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
