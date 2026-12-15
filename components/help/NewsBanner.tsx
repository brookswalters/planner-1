"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { markNewsSeen, NEWS_EVENT, NEWS_SEEN_KEY, unseenNews, type NewsItem } from "@/lib/whats-new";

/** A one-line note at the top of the page when there's an update this device hasn't seen. */
export function NewsBanner() {
  const path = usePathname();
  const [unseen, setUnseen] = useState<NewsItem[]>([]);
  useEffect(() => {
    const load = () => setUnseen(unseenNews(localStorage.getItem(NEWS_SEEN_KEY)));
    const t = setTimeout(load, 0);
    window.addEventListener(NEWS_EVENT, load);
    return () => {
      clearTimeout(t);
      window.removeEventListener(NEWS_EVENT, load);
    };
  }, []);
  if (!unseen.length || path === "/whats-new") return null;
  const more = unseen.length - 1;
  return (
    <div role="status" className="mb-3 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 py-1 pl-3 pr-1 text-sm dark:border-amber-900 dark:bg-amber-950">
      <Link href="/whats-new" className="min-h-11 min-w-0 flex-1 py-2.5 leading-snug">
        <span aria-hidden>✨ </span>
        <strong>New:</strong> {unseen[0].title}
        {more > 0 && <span className="text-stone-500"> and {more} more</span>}
        <span className="whitespace-nowrap text-amber-700 dark:text-amber-300"> · See what&apos;s new</span>
      </Link>
      <button className="btn-ghost h-11 w-11 shrink-0 px-0 text-stone-500" onClick={markNewsSeen} aria-label="Dismiss what's new">
        ✕
      </button>
    </div>
  );
}
