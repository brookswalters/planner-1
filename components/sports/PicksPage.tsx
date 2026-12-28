"use client";
// Picks as its own page, reached from Sports. Owner-only like the rest of Sports; never sent to Claude.
import Link from "next/link";
import { PicksTab } from "./Picks";
import { useSports } from "./useSports";

export function PicksPage() {
  const api = useSports();
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div>
        <Link href="/sports" className="text-sm text-stone-500 hover:underline">
          ‹ Sports
        </Link>
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Picks</h1>
      </div>
      {!api.loaded ? (
        <p className="text-stone-500">Loading…</p>
      ) : !api.ready ? (
        <p className="card p-4 text-stone-600 dark:text-stone-400">
          Picks needs one database update: run <code>supabase/migrations/20270131000000_sports.sql</code> in the Supabase SQL editor, then reload.
        </p>
      ) : (
        <PicksTab api={api} />
      )}
    </div>
  );
}
