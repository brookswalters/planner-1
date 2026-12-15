"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { helpFor } from "@/lib/help";

/** Bottom of every page: how to use this screen, and the update log. */
export function HelpFooter({ home }: { home: string }) {
  const raw = usePathname();
  const path = raw === "/" ? home : raw;
  if (path === "/help" || path === "/whats-new" || path === "/pencil") return null;
  const topic = helpFor(path);
  return (
    <footer className="mx-auto mt-10 flex max-w-2xl flex-wrap items-center justify-center gap-x-2 text-sm text-stone-500">
      <Link href={topic ? `/help#${topic.id}` : "/help"} className="btn-ghost min-h-11 px-3">
        ❓ {topic ? `How to use ${topic.title}` : "Help"}
      </Link>
      <span aria-hidden>·</span>
      <Link href="/whats-new" className="btn-ghost min-h-11 px-3">
        ✨ What&apos;s new
      </Link>
    </footer>
  );
}
