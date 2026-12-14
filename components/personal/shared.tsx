"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useData } from "@/components/DataProvider";
import { supabaseBrowser } from "@/lib/supabase/client";

const SECTIONS = [
  { href: "/journal", label: "Journal" },
  { href: "/media", label: "Watch & read" },
  { href: "/trips", label: "Trips" },
];

/** Journal, Watch & read and Trips share one "Personal" spot in the nav; these tabs move between them. */
export function PersonalTabs() {
  const path = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto" aria-label="Personal">
      {SECTIONS.map((s) => {
        const on = path === s.href || path.startsWith(s.href + "/");
        return (
          <Link
            key={s.href}
            href={s.href}
            aria-current={on ? "page" : undefined}
            className={`btn shrink-0 px-4 ${on ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "text-stone-600 dark:text-stone-400"}`}
          >
            {s.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function PersonalPage({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-bold tracking-tight md:text-3xl">{title}</h1>
        {action}
      </div>
      <PersonalTabs />
      {children}
    </div>
  );
}

export const H2 = ({ children }: { children: ReactNode }) => (
  <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">{children}</h2>
);

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm text-stone-500">{label}</span>
      {children}
    </label>
  );
}

/** A labelled group of buttons (a <label> would hand its text to the first button). */
export function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label}>
      <span className="mb-1 block text-sm text-stone-500">{label}</span>
      {children}
    </div>
  );
}

export function Chip({ on, onClick, children, label }: { on: boolean; onClick: () => void; children: ReactNode; label?: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      onClick={onClick}
      className={`min-h-11 rounded-full border px-3 text-sm ${on ? "border-green-700 bg-green-700 text-white" : "border-stone-300 dark:border-stone-700"}`}
    >
      {children}
    </button>
  );
}

/** Names from People (nickname first, pinned people first), for "with" and "recommended by" pickers. */
export function usePeopleNames() {
  const { userId } = useData();
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    supabaseBrowser()
      .from("people")
      .select("name, nickname, pinned")
      .order("pinned", { ascending: false })
      .order("name")
      .then(({ data }) => {
        if (live)
          setNames([...new Set((data ?? []).map((p) => ((p.nickname as string | null) || (p.name as string)).trim()).filter(Boolean))]);
      });
    return () => {
      live = false;
    };
  }, [userId]);
  return names;
}
