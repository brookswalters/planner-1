"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { markNewsSeen, NEWS, NEWS_SEEN_KEY, unseenNews } from "@/lib/whats-new";

/** The update log. Opening it marks everything as seen on this device. */
export function WhatsNewView() {
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  useEffect(() => {
    const t = setTimeout(() => {
      setFresh(new Set(unseenNews(localStorage.getItem(NEWS_SEEN_KEY)).map((n) => n.id)));
      markNewsSeen();
    }, 0);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">What&apos;s new</h1>
        <Link href="/help" className="btn-outline">
          ❓ Help
        </Link>
      </div>
      <ul className="space-y-3">
        {NEWS.map((n) => (
          <li key={n.id} className="card p-4">
            <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-stone-500">
              <time dateTime={n.date}>{dayLabel(n.date)}</time>
              {fresh.has(n.id) && <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800 dark:bg-amber-900 dark:text-amber-100">New</span>}
            </div>
            <h2 className="text-lg font-semibold">{n.title}</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-stone-700 dark:text-stone-300">
              {n.items.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
            {n.href && (
              <Link href={n.href} className="btn-outline mt-3">
                Try it
              </Link>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

const dayLabel = (d: string) =>
  new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });
