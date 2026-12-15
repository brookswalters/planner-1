"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";
import { TAB_EVENT, phoneTabs, readTabs } from "@/components/phoneTabs";

const CORE = [
  { href: "/today", emoji: "☀️", label: "Today" },
  { href: "/lists", emoji: "📋", label: "Lists" },
  { href: "/week", emoji: "📊", label: "Week" },
  { href: "/goals", emoji: "🎯", label: "Goals" },
];

/** Phone: the everyday pages that aren't in the tab bar right now (it's customizable). */
export function MissingTabs() {
  const { profile } = useData();
  const [saved, setSaved] = useState<string[] | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const load = () => {
      setSaved(readTabs());
      setReady(true);
    };
    const t = setTimeout(load, 0);
    window.addEventListener(TAB_EVENT, load);
    return () => {
      clearTimeout(t);
      window.removeEventListener(TAB_EVENT, load);
    };
  }, []);
  if (!ready) return null;
  const home = profile?.home === "lists" ? "/lists" : "/today";
  const inBar = new Set([home, ...phoneTabs(home, saved)]);
  const missing = CORE.filter((c) => !inBar.has(c.href));
  if (!missing.length) return null;
  return (
    <div className="flex flex-wrap gap-2 md:hidden" aria-label="Not in your tab bar">
      {missing.map((m) => (
        <Link key={m.href} href={m.href} className="btn-outline">
          <span aria-hidden>{m.emoji}</span> {m.label}
        </Link>
      ))}
    </div>
  );
}
