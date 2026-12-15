"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { HELP } from "@/lib/help";

/** How to use each screen. Opens the section named in the address (#meals) and can be searched. */
export function HelpView() {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    const go = () => {
      const id = decodeURIComponent(location.hash.slice(1));
      if (!HELP.some((t) => t.id === id)) return;
      setOpen(id);
      setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: "start" }), 50);
    };
    const t = setTimeout(go, 0);
    window.addEventListener("hashchange", go);
    return () => {
      clearTimeout(t);
      window.removeEventListener("hashchange", go);
    };
  }, []);

  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return HELP;
    return HELP.filter((t) => {
      const text = [t.title, t.what, ...t.steps, ...(t.tips ?? [])].join(" ").toLowerCase();
      return words.every((w) => text.includes(w));
    });
  }, [q]);

  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Help</h1>
        <Link href="/whats-new" className="btn-outline">
          ✨ What&apos;s new
        </Link>
      </div>
      <input className="input" type="search" placeholder="Search: fridge, swipe, calendar…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search help" />
      {shown.length === 0 && <p className="text-stone-500">Nothing matches “{q}”.</p>}
      <ul className="space-y-2">
        {shown.map((t) => {
          const isOpen = open === t.id || (q.trim() !== "" && shown.length <= 3);
          return (
            <li key={t.id} id={t.id} className="card scroll-mt-20 overflow-hidden">
              <button
                className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left"
                aria-expanded={isOpen}
                onClick={() => {
                  setOpen(isOpen ? null : t.id);
                  history.replaceState(null, "", isOpen ? location.pathname : `#${t.id}`);
                }}
              >
                <span className="text-2xl" aria-hidden>
                  {t.emoji}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{t.title}</span>
                  {!isOpen && <span className="block truncate text-sm text-stone-500">{t.what}</span>}
                </span>
                <span className={`text-stone-400 transition-transform ${isOpen ? "rotate-90" : ""}`} aria-hidden>
                  ›
                </span>
              </button>
              {isOpen && (
                <div className="space-y-3 border-t border-stone-100 px-4 pb-4 pt-3 dark:border-stone-800">
                  <p className="text-stone-700 dark:text-stone-300">{t.what}</p>
                  <ol className="list-decimal space-y-2 pl-5">
                    {t.steps.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ol>
                  {t.tips && (
                    <ul className="space-y-1 rounded-xl bg-stone-50 p-3 text-sm text-stone-600 dark:bg-stone-950 dark:text-stone-400">
                      {t.tips.map((s) => (
                        <li key={s}>💡 {s}</li>
                      ))}
                    </ul>
                  )}
                  {(t.open ?? t.paths[0]) && (
                    <Link href={t.open ?? t.paths[0]} className="btn-primary">
                      Open {t.title}
                    </Link>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
